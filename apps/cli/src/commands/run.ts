/**
 * Responsibilities: `game-agent run --config <file>`: run one agent against a real game over MCP with an optional OpenAI-compatible model, hosted by the kernel app layer.
 * Contracts: The config selects the tree, visibility, MCP connection, model, runtime policies and optional checkpoint and trace files.
 * Constraints: Model API keys and game header values come from the environment and are never printed. Stops cleanly on SIGINT or SIGTERM.
 */
import { dirname, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { GoalBoard, type AgentRuntimeOptions, type GoalDefinition } from '@game-agent/agent-runtime'
import { GameAgentHost, createAppContext } from '@game-agent/app'
import { validateTreeDefinition } from '@game-agent/behavior-tree'
import { isJsonObject, type JsonObject, type JsonValue } from '@game-agent/contracts'
import { DecisionEngine } from '@game-agent/decision'
import { isQuotaActionList, validateQuotaPolicy, validateVisibilityPolicy, type VisibilityPolicy } from '@game-agent/gateway'
import { OpenAiCompatibleModelAdapter } from '@game-agent/model-openai-compatible'
import { systemClock, systemIds, systemRng } from '@game-agent/ports'
import { FanOutTraceSink, JsonlTraceSink, type TraceRecord, type TraceSink } from '@game-agent/trace'
import { McpTransportAdapter } from '@game-agent/transport-mcp'
import { withRunCheckpoint } from '../checkpoint.ts'
import { CliError, readJsonFile, requireOption, type Output } from '../io.ts'
import { watchFleet, type ManagedConfig } from '../managed.ts'

type RunConfig = RuntimeConfig & ({ tree: string; fleet?: never } | { tree?: string; fleet: ManagedConfig })
type Control = Pick<AgentRuntimeOptions, 'tree' | 'profile'> | { fleet: ManagedConfig }

interface RuntimeConfig extends Pick<AgentRuntimeOptions, 'world' | 'profile' | 'messageActions' | 'decisionBudget' | 'retainedTurns'> {
  agentId: string
  visibility: string
  game: {
    url: string
    snapshotTool: string
    eventsTool?: string
    statusTool?: string
    headers?: Record<string, { env: string; prefix?: string }>
    resourceConsumingTools?: string[]
    honorsIdempotencyKey?: boolean
    maxPagesPerPoll?: number
    callTimeoutMs?: number
    canPauseGameTime?: boolean
  }
  model?: { baseUrl: string; model: string; apiKeyEnv: string }
  gameRules?: string
  persona?: string
  quota?: AgentRuntimeOptions['quota']
  checkpoint?: string
  goals?: readonly GoalDefinition[]
  members?: readonly { agentId: string; role: string }[]
  jitter?: { minMs: number; maxMs: number }
  trace?: string
}

function field<T>(source: Record<string, JsonValue>, key: string, check: (value: JsonValue | undefined) => boolean, message: string): T {
  const value = source[key]
  if (!check(value)) throw new CliError(`config: ${message}`)
  return value as T
}

function optionsObject(value: JsonValue | undefined, name: string, keys: readonly string[]): JsonObject {
  if (!isJsonObject(value) || Object.keys(value).some(key => !keys.includes(key))) throw new CliError(`config: invalid "${name}" settings`)
  return value
}

function isDecisionBudgetPath(value: string): boolean {
  const segments = value.split('/')
  return segments[0] === 'root' && segments.slice(1).every(segment => segment.length > 0 && [...segment].every(char => char >= '0' && char <= '9'))
}

function validateRuntimeOptions(source: JsonObject): void {
  const named = (value: unknown) => typeof value === 'string' && value.trim() !== ''
  const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0
  const count = (value: unknown) => amount(value) && Number.isSafeInteger(value)
  if (source['retainedTurns'] !== undefined && (!count(source['retainedTurns']) || source['retainedTurns'] === 0)) {
    throw new CliError('config: "retainedTurns" must be a positive integer')
  }
  if (source['checkpoint'] !== undefined && !named(source['checkpoint'])) throw new CliError('config: "checkpoint" must be a non-empty path')
  const members = source['members']
  const goals = source['goals']
  if (members !== undefined && (!Array.isArray(members) ||
      !members.every(member => isJsonObject(member) && named(member['agentId']) && named(member['role'])) ||
      !members.some(member => isJsonObject(member) && member['agentId'] === source['agentId']))) {
    throw new CliError('config: "members" must include the current agent and a role for each member')
  }
  if (goals !== undefined) {
    if (!Array.isArray(goals) || !goals.every(isJsonObject)) throw new CliError('config: "goals" must be an array of goals')
    const local = goals.filter(goal => goal['owner'] === source['agentId'])
    const localIds = new Set(local.map(goal => goal['id']))
    if (local.some(goal => Array.isArray(goal['dependsOn']) && goal['dependsOn'].some(id => !localIds.has(id)))) {
      throw new CliError('config: "goals" for this agent must depend only on local goals')
    }
  }
  if (source['fleet'] !== undefined) {
    const fleet = optionsObject(source['fleet'], 'fleet', ['file', 'account', 'pollMs'])
    const poll = fleet['pollMs']
    if (!named(fleet['file']) || !named(fleet['account']) || (poll !== undefined &&
        (typeof poll !== 'number' || !Number.isInteger(poll) || poll < 100 || poll > 60_000))) throw new CliError('config: invalid "fleet" settings')
  }
  if (source['world'] !== undefined) {
    const world = optionsObject(source['world'], 'world', ['historyLimit', 'fields'])
    const fields = world['fields'] === undefined ? [] : world['fields']
    if (!Array.isArray(fields) || (world['historyLimit'] !== undefined && !count(world['historyLimit']))) {
      throw new CliError('config: invalid "world.fields" or "world.historyLimit"')
    }
    const seen = new Set<string>()
    for (const value of fields) {
      const rule = optionsObject(value, 'world.fields', ['view', 'field', 'ttlMs', 'rememberMs', 'invalidateOn'])
      const key = JSON.stringify([rule['view'], rule['field']])
      const events = rule['invalidateOn']
      if (!named(rule['view']) || !named(rule['field']) || seen.has(key)
        || [rule['ttlMs'], rule['rememberMs']].some(ms => ms !== undefined && (!count(ms) || ms === 0))
        || (events !== undefined && (!Array.isArray(events) || !events.every(named)))) {
        throw new CliError('config: invalid or duplicate "world.fields" entry')
      }
      seen.add(key)
    }
  }
  if (source['decisionBudget'] !== undefined) {
    const keys = ['dailyCalls', 'dailyTokens', 'maxConcurrent', 'minIntervalMs']
    const budget = optionsObject(source['decisionBudget'], 'decisionBudget', [...keys, 'pricing', 'path'])
    const path = budget['path']
    if (keys.some(key => budget[key] !== undefined && !count(budget[key])) ||
        (path !== undefined && (typeof path !== 'string' || !isDecisionBudgetPath(path)))) {
      throw new CliError('config: invalid "decisionBudget" limit or path')
    }
    if (budget['pricing'] !== undefined) {
      const rates = ['inputPerMillion', 'outputPerMillion', 'dailyCost']
      const pricing = optionsObject(budget['pricing'], 'decisionBudget.pricing', rates)
      if (!rates.every(key => amount(pricing[key]))) throw new CliError('config: invalid "decisionBudget.pricing"')
    }
  }
  if (source['profile'] !== undefined) {
    const profile = optionsObject(source['profile'], 'profile', ['risk', 'language', 'messagesPerDay', 'goals'])
    const goals = profile['goals']
    if (!named(profile['risk']) || !named(profile['language']) || !count(profile['messagesPerDay']) ||
        (goals !== undefined && (!isJsonObject(goals) || !Object.entries(goals).every(([key, weight]) => named(key) && amount(weight))))) {
      throw new CliError('config: invalid "profile"')
    }
  }
  if (source['messageActions'] !== undefined && !isQuotaActionList(source['messageActions'])) {
    throw new CliError('config: "messageActions" must be a non-empty list of distinct action names')
  }
  if (source['quota'] !== undefined) {
    const quota = optionsObject(source['quota'], 'quota', ['dailyTotal', 'dailyPerAction', 'dailyGroups', 'dayOffsetMinutes', 'spending'])
    if (quota['spending'] !== undefined) {
      optionsObject(quota['spending'], 'quota.spending', ['currency', 'dailyLimit', 'totalLimit'])
    }
    try {
      validateQuotaPolicy(quota)
    } catch (error) {
      if (!(error instanceof TypeError)) throw error
      throw new CliError(`config: ${error.message}`)
    }
  }
}

export function parseRunConfig(raw: unknown): RunConfig {
  if (!isJsonObject(raw as JsonValue)) throw new CliError('config must be a JSON object')
  const source = raw as Record<string, JsonValue>
  const isString = (value: JsonValue | undefined): boolean => typeof value === 'string' && value !== ''
  const game = field<Record<string, JsonValue>>(source, 'game', (value) => isJsonObject(value as JsonValue), '"game" must be an object')
  field(game, 'url', isString, '"game.url" is required')
  field(game, 'snapshotTool', isString, '"game.snapshotTool" is required')
  if (game['headers'] !== undefined) {
    const headers = field<Record<string, JsonValue>>(game, 'headers', (value) => isJsonObject(value as JsonValue), '"game.headers" must be an object')
    for (const [name, rawHeader] of Object.entries(headers)) {
      if (!isJsonObject(rawHeader as JsonValue)) throw new CliError('config: each "game.headers" value must be an object')
      const header = rawHeader as Record<string, JsonValue>
      field(header, 'env', isString, 'each "game.headers" value needs a non-empty "env"')
      if (header['prefix'] !== undefined && typeof header['prefix'] !== 'string') {
        throw new CliError('config: "game.headers" prefix must be a string for header ' + name)
      }
    }
  }
  if (
    game['resourceConsumingTools'] !== undefined &&
    (!Array.isArray(game['resourceConsumingTools']) || !game['resourceConsumingTools'].every((name) => typeof name === 'string' && name !== ''))
  ) {
    throw new CliError('config: "game.resourceConsumingTools" must be an array of non-empty strings')
  }
  if (game['honorsIdempotencyKey'] !== undefined && typeof game['honorsIdempotencyKey'] !== 'boolean') {
    throw new CliError('config: "game.honorsIdempotencyKey" must be a boolean')
  }
  if (game['maxPagesPerPoll'] !== undefined && (typeof game['maxPagesPerPoll'] !== 'number' || !Number.isInteger(game['maxPagesPerPoll']) || game['maxPagesPerPoll'] < 1)) {
    throw new CliError('config: "game.maxPagesPerPoll" must be a positive integer')
  }
  validateRuntimeOptions(source)
  field(source, 'agentId', isString, '"agentId" is required')
  if (source['fleet'] === undefined || source['tree'] !== undefined) field(source, 'tree', isString, '"tree" is required')
  field(source, 'visibility', isString, '"visibility" is required')
  return source as unknown as RunConfig
}

export function resolveGameHeaders(
  definitions: RunConfig['game']['headers'],
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Readonly<Record<string, string>> | undefined {
  if (definitions === undefined) return undefined
  const entries = Object.entries(definitions).map(([name, definition]) => {
    const value = Object.hasOwn(environment, definition.env) ? environment[definition.env] : undefined
    if (value === undefined || value === '') throw new CliError('environment variable ' + definition.env + ' is not set')
    return [name, (definition.prefix ?? '') + value]
  })
  const headers = Object.fromEntries(entries)
  try {
    new Headers(headers)
  } catch {
    throw new CliError('config: "game.headers" contains an invalid HTTP header name or value')
  }
  return headers
}

function formatRecord(record: TraceRecord): string {
  return `${new Date(record.at).toISOString()}  ${record.agentId}  ${record.category.padEnd(10)} ${record.name}  ${JSON.stringify(record.detail)}`
}

/** Run the `run` command until interrupted. */
export async function runCommand(argv: readonly string[], out: Output): Promise<number> {
  const { values } = parseArgs({ args: [...argv], options: { config: { type: 'string' } } })
  const configPath = resolve(requireOption(values.config, 'config'))
  const base = dirname(configPath)
  const config = parseRunConfig(await readJsonFile(configPath))
  const checkpoint = config.checkpoint === undefined ? undefined : resolve(base, config.checkpoint)
  const inputs = [configPath, config.visibility, ...(config.tree ? [config.tree] : [])].map(name => resolve(base, name))
  const fleetPath = config.fleet && resolve(base, config.fleet.file)
  if (fleetPath) inputs.push(fleetPath, fleetPath + '.lock', fleetPath + '.lock.lock')
  // A trace may append and a checkpoint may replace files. Neither may target inputs or another writer's lock.
  const writes = [
    ...(checkpoint ? [checkpoint, checkpoint + '.lock', checkpoint + '.lock.lock'] : []),
    ...(config.trace ? [resolve(base, config.trace)] : []),
  ]
  for (const output of writes) {
    if (inputs.some(input => relative(input, output) === '') ||
        (fleetPath && /^(?:agent|account)-[0-9a-f]{64}/i.test(output.slice(fleetPath.length + 1)) &&
          relative(fleetPath + '.', output.slice(0, fleetPath.length + 1)) === '')) {
      throw new CliError('config: checkpoint, trace, input files and fleet locks must be separate')
    }
    inputs.push(output)
  }

  let control: Control
  if (config.fleet !== undefined) {
    control = { fleet: { ...config.fleet, file: resolve(base, config.fleet.file) } }
  } else {
    const treeValidation = validateTreeDefinition(await readJsonFile(resolve(base, config.tree)))
    if (!treeValidation.ok) throw new CliError(`tree ${config.tree} is invalid; run "game-agent tree validate"`)
    control = { tree: treeValidation.tree, ...(config.profile === undefined ? {} : { profile: config.profile }) }
  }
  const visibilityValue = await readJsonFile(resolve(base, config.visibility))
  try {
    validateVisibilityPolicy(visibilityValue)
  } catch (error) {
    throw new CliError(error instanceof Error ? 'config: visibility: ' + error.message : 'config: invalid visibility policy')
  }
  const visibility = visibilityValue as VisibilityPolicy
  const goals = config.goals === undefined ? undefined : new GoalBoard(config.members ?? [{ agentId: config.agentId, role: 'member' }], config.goals)
  const gameHeaders = resolveGameHeaders(config.game.headers)

  let decision: DecisionEngine | undefined
  if (config.model !== undefined) {
    const apiKey = process.env[config.model.apiKeyEnv]
    if (apiKey === undefined || apiKey === '') throw new CliError(`environment variable ${config.model.apiKeyEnv} is not set`)
    decision = new DecisionEngine({
      model: new OpenAiCompatibleModelAdapter({ baseUrl: config.model.baseUrl, model: config.model.model, apiKey }),
      gameRules: config.gameRules ?? '',
    })
  }

  const console: TraceSink = { write: (record) => out.line(formatRecord(record)) }
  const file = config.trace === undefined ? undefined : new JsonlTraceSink(resolve(base, config.trace))
  const trace = file === undefined ? console : new FanOutTraceSink([console, file])
  const transport = new McpTransportAdapter({
    connection: { kind: 'streamable-http', url: config.game.url, ...(gameHeaders === undefined ? {} : { headers: gameHeaders }) },
    agentId: config.agentId,
    snapshotTool: config.game.snapshotTool,
    ...(config.game.eventsTool === undefined ? {} : { eventsTool: config.game.eventsTool }),
    ...(config.game.statusTool === undefined ? {} : { statusTool: config.game.statusTool }),
    ...(config.game.resourceConsumingTools === undefined ? {} : { resourceConsumingTools: config.game.resourceConsumingTools }),
    ...(config.game.honorsIdempotencyKey === undefined ? {} : { honorsIdempotencyKey: config.game.honorsIdempotencyKey }),
    ...(config.game.maxPagesPerPoll === undefined ? {} : { maxPagesPerPoll: config.game.maxPagesPerPoll }),
    callTimeoutMs: config.game.callTimeoutMs ?? 120_000,
    canPauseGameTime: config.game.canPauseGameTime ?? false,
  })

  const options: Omit<AgentRuntimeOptions, 'tree' | 'profile'> = {
    agentId: config.agentId,
    transport,
    visibility,
    quota: config.quota ?? { dailyTotal: 1_000 },
    jitter: config.jitter ?? { minMs: 300, maxMs: 2_500 },
    clock: systemClock,
    rng: systemRng,
    ids: systemIds,
    delay: (milliseconds, signal) =>
      new Promise((resolveDelay, reject) => {
        const timer = setTimeout(resolveDelay, milliseconds)
        signal?.addEventListener('abort', () => {
          clearTimeout(timer)
          reject(signal.reason)
        })
      }),
    trace,
    ...(decision === undefined ? {} : { decision }),
    ...(config.persona === undefined ? {} : { persona: config.persona }),
    ...(config.messageActions === undefined ? {} : { messageActions: config.messageActions }),
    ...(config.world === undefined ? {} : { world: config.world }),
    ...(goals === undefined ? {} : { goals }),
    ...(config.decisionBudget === undefined ? {} : { decisionBudget: config.decisionBudget }),
    ...(config.retainedTurns === undefined ? {} : { retainedTurns: config.retainedTurns }),
  }
  try {
    if (checkpoint === undefined) await runAgent(options, control, out)
    else await withRunCheckpoint(checkpoint, config.agentId, config.game.url, store => runAgent({ ...options, checkpoint: store }, control, out), config.fleet?.account)
  } finally {
    await file?.flush()
  }
  return 0
}

async function runAgent(options: Omit<AgentRuntimeOptions, 'tree' | 'profile'>, control: Control, out: Output): Promise<void> {
  const ctx = createAppContext()
  const fiber = await ctx.plugin(GameAgentHost, { clock: systemClock, heartbeatMs: 30_000 })
  let watcher: Awaited<ReturnType<typeof watchFleet>> | undefined
  try {
    if ('fleet' in control) watcher = await watchFleet(ctx.gameAgents, control.fleet, options)
    else await ctx.gameAgents.spawn({ ...options, ...control })
    out.line(`agent ${options.agentId} ${watcher ? 'is watching fleet control' : 'is running'}; press Ctrl+C to stop`)
    await new Promise<void>((resolveStop) => {
      const stop = () => {
        process.off('SIGINT', stop)
        process.off('SIGTERM', stop)
        resolveStop()
      }
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
    })
  } finally {
    try {
      await watcher?.stop()
    } finally {
      try {
        await ctx.gameAgents.stopAll()
      } finally {
        await fiber.dispose()
      }
    }
  }
}
