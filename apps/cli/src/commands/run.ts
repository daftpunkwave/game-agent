/**
 * Responsibilities: `game-agent run --config <file>`: run one agent against a real game over MCP with an optional OpenAI-compatible model, hosted by the kernel app layer.
 * Contracts: The config names the tree, visibility policy, MCP endpoint, optional environment-backed game headers, and optional model endpoint and API key; traces stream to stdout and optionally to a JSON Lines file.
 * Constraints: Model API keys and game header values come from the environment and are never printed. Stops cleanly on SIGINT or SIGTERM.
 */
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { GameAgentHost, createAppContext } from '@game-agent/app'
import { validateTreeDefinition } from '@game-agent/behavior-tree'
import { isJsonObject, type JsonValue } from '@game-agent/contracts'
import { DecisionEngine } from '@game-agent/decision'
import type { VisibilityPolicy } from '@game-agent/gateway'
import { OpenAiCompatibleModelAdapter } from '@game-agent/model-openai-compatible'
import { systemClock, systemIds, systemRng } from '@game-agent/ports'
import { FanOutTraceSink, JsonlTraceSink, type TraceRecord, type TraceSink } from '@game-agent/trace'
import { McpTransportAdapter } from '@game-agent/transport-mcp'
import { CliError, readJsonFile, requireOption, type Output } from '../io.ts'

interface RunConfig {
  agentId: string
  tree: string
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
  quota?: { dailyTotal?: number; dailyPerAction?: Record<string, number> }
  jitter?: { minMs: number; maxMs: number }
  trace?: string
}

function field<T>(source: Record<string, JsonValue>, key: string, check: (value: JsonValue | undefined) => boolean, message: string): T {
  const value = source[key]
  if (!check(value)) throw new CliError(`config: ${message}`)
  return value as T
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
  return {
    ...(source as unknown as RunConfig),
    agentId: field(source, 'agentId', isString, '"agentId" is required'),
    tree: field(source, 'tree', isString, '"tree" is required'),
    visibility: field(source, 'visibility', isString, '"visibility" is required'),
  }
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

  const treeValidation = validateTreeDefinition(await readJsonFile(resolve(base, config.tree)))
  if (!treeValidation.ok) throw new CliError(`tree ${config.tree} is invalid; run "game-agent tree validate"`)
  const visibility = (await readJsonFile(resolve(base, config.visibility))) as VisibilityPolicy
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

  const ctx = createAppContext()
  const fiber = await ctx.plugin(GameAgentHost, { clock: systemClock, heartbeatMs: 30_000 })
  await ctx.gameAgents.spawn({
    agentId: config.agentId,
    transport,
    tree: treeValidation.tree,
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
  })
  out.line(`agent ${config.agentId} is running; press Ctrl+C to stop`)

  await new Promise<void>((resolveStop) => {
    process.once('SIGINT', () => resolveStop())
    process.once('SIGTERM', () => resolveStop())
  })
  await fiber.dispose()
  await ctx.gameAgents?.stopAll()
  await file?.flush()
  return 0
}
