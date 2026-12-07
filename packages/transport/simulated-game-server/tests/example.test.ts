/**
 * Responsibilities: Keep `examples/simulated-game-server` runnable: its tree validates against the server's actions, its agent configs point at the server's endpoints and reserved tools, and the tree drives an agent that settles an upgrade.
 * Contracts: Reads the example files from the repository; runs the agent against an in-process server with a ManualClock.
 * Constraints: No external network and no model.
 */
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentRuntime } from '@game-agent/agent-runtime'
import { ConditionRegistry, validateTreeDefinition } from '@game-agent/behavior-tree'
import type { VisibilityPolicy } from '@game-agent/gateway'
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'
import { DEFAULT_GAME_RULES } from '@game-agent/simulated-game'
import { MemoryTraceSink } from '@game-agent/trace'
import { McpTransportAdapter } from '@game-agent/transport-mcp'
import { startSimulatedGameServer, type SimulatedGameServer } from '../src/index.ts'

const EXAMPLE = resolve(import.meta.dirname, '../../../../examples/simulated-game-server')
const readJson = async (name: string) => JSON.parse(await readFile(resolve(EXAMPLE, name), 'utf8')) as Record<string, unknown>

const servers: SimulatedGameServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
})

describe('examples/simulated-game-server', () => {
  it('targets the server endpoints, reserved tools, and actions', async () => {
    const clock = new ManualClock(0)
    const server = await startSimulatedGameServer({ serviceCredential: 'example-test-credential', baseClock: clock, rng: new SeededRng(1), timers: { set: () => undefined, clear: () => undefined } })
    servers.push(server)
    const validation = validateTreeDefinition(await readJson('tree.json'), {
      conditions: ConditionRegistry.withBuiltins().names(),
      actions: new Set(server.world.actions().map((action) => action.name)),
    })
    expect(validation.ok ? [] : validation.problems).toEqual([])
    for (const [file, accountId] of [['agent.json', 'account-1'], ['agent-2.json', 'account-2']] as const) {
      const config = await readJson(file)
      const game = config['game'] as Record<string, unknown>
      expect(config['agentId']).toBe(accountId)
      const endpoint = new URL(game['url'] as string)
      expect(endpoint.pathname).toBe('/accounts/' + accountId + '/mcp')
      expect(endpoint.searchParams.has('key')).toBe(false)
      expect([game['snapshotTool'], game['eventsTool'], game['statusTool']]).toEqual(['get_state', 'poll_events', 'command_status'])
      expect(game['headers']).toEqual({ authorization: { env: 'GAME_AGENT_SIM_SERVICE_KEY', prefix: 'Bearer ' } })
      expect(game['resourceConsumingTools']).toEqual(['upgrade', 'train'])
      expect(game['honorsIdempotencyKey']).toBe(true)
      expect(config).not.toHaveProperty('model')
    }
  })

  it('drives an agent through a farm upgrade with the example tree and visibility policy', async () => {
    const clock = new ManualClock(Date.UTC(2026, 0, 1, 8))
    const credential = 'example-test-credential'
    const server = await startSimulatedGameServer({
      serviceCredential: credential,
      baseClock: clock,
      rng: new SeededRng(1),
      timers: { set: () => undefined, clear: () => undefined },
      rules: { ...DEFAULT_GAME_RULES, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 0 }, ambientChatIntervalMs: 0 },
    })
    servers.push(server)
    const validation = validateTreeDefinition(await readJson('tree.json'))
    if (!validation.ok) throw new Error('example tree is invalid')
    const config = await readJson('agent.json')
    const game = config['game'] as Record<string, unknown>
    const configuredHeaders = game['headers'] as Record<string, { env: string; prefix?: string }>
    const trace = new MemoryTraceSink(500)
    const transport = new McpTransportAdapter({
      connection: {
        kind: 'streamable-http',
        url: server.accountUrl('account-1'),
        headers: { authorization: (configuredHeaders['authorization']?.prefix ?? '') + credential },
      },
      agentId: 'account-1',
      snapshotTool: 'get_state',
      eventsTool: 'poll_events',
      statusTool: 'command_status',
      resourceConsumingTools: game['resourceConsumingTools'] as string[],
      honorsIdempotencyKey: game['honorsIdempotencyKey'] as boolean,
      maxPagesPerPoll: game['maxPagesPerPoll'] as number,
      callTimeoutMs: 10_000,
      clock,
    })
    const runtime = new AgentRuntime({
      agentId: 'account-1',
      transport,
      tree: validation.tree,
      visibility: (await readJson('visibility.json')) as unknown as VisibilityPolicy,
      quota: { dailyTotal: 100 },
      jitter: { minMs: 0, maxMs: 0 },
      clock,
      rng: new SeededRng(1),
      ids: new SequentialIds(),
      delay: async () => {},
      trace,
    })
    await runtime.start()
    const actions = await transport.listActions()
    expect(actions.filter((action) => action.consumesResources).map((action) => action.name).sort()).toEqual(['train', 'upgrade'])
    // account-1 starts with 150 wood: the first session upgrades the farm to level 2 (40 wood, ten minutes), the
    // session after it settles upgrades to level 3 (80 wood, twenty minutes), and the remaining 30 wood is below
    // the tree's threshold, so later sessions gather. Like the agent host, step when work finished, at the tree's
    // wake time, or at a heartbeat; the heartbeat is what pulls settlement events from a pull-based transport.
    const heartbeatMs = 5 * 60_000
    let wake = true
    runtime.onWake(() => {
      wake = true
    })
    let nextStepAt = clock.now()
    const end = clock.now() + 40 * 60_000
    while (clock.now() < end) {
      if (wake || clock.now() >= nextStepAt) {
        wake = false
        server.tick()
        const result = await runtime.step()
        await runtime.settle()
        nextStepAt = Math.min(result.wakeAt ?? Number.POSITIVE_INFINITY, clock.now() + heartbeatMs)
      }
      clock.advance(60_000)
    }
    await runtime.stop()
    const intents = trace.records().filter((record) => record.category === 'intent').map((record) => `${record.name}:${String(record.detail['action'])}`)
    expect(intents.slice(0, 3)).toEqual(['intent.accepted:upgrade', 'intent.accepted:upgrade', 'intent.completed:gather'])
    expect(trace.records().filter((record) => record.category === 'settlement').map((record) => record.name)).toEqual(['building.upgraded', 'building.upgraded'])
    expect(server.world.snapshot('account-1').views['city']).toMatchObject({ farm: 3, upgrading: [] })
  })
})
