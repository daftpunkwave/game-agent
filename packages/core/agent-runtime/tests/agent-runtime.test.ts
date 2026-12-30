/**
 * Responsibilities: Verify the agent loop against the simulated game, including rule branches, settled commands, AI proposals, visible fields, and wake-ups for pending transport events.
 * Contracts: Uses ManualClock, SeededRng, SequentialIds, ScriptedModelAdapter, and SimulatedGameTransport.
 * Constraints: Deterministic; `settle()` is awaited after each step so asynchronous work completes before assertions.
 */
import { describe, expect, it } from 'vitest'
import { TREE_FORMAT, type TreeDefinition } from '@game-agent/behavior-tree'
import { DecisionEngine, ScriptedModelAdapter, type ModelAdapter, type ModelResponse } from '@game-agent/decision'
import type { VisibilityPolicy } from '@game-agent/gateway'
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'
import { MemoryTraceSink } from '@game-agent/trace'
import { SimulatedGameTransport } from '@game-agent/transport-simulated'
import { AgentRuntime } from '../src/index.ts'

const visibility: VisibilityPolicy = {
  views: { city: { fields: [{ path: 'food' }, { path: 'wood' }, { path: 'farmLevel' }, { path: 'upgrading' }] } },
  events: { 'farm.upgraded': { fields: [{ path: 'farmLevel' }], tags: ['spending'] } },
  budget: { maxStringLength: 200, maxArrayItems: 20, maxFieldsPerView: 20 },
}

const tree: TreeDefinition = {
  format: TREE_FORMAT,
  id: 'farm-loop',
  version: 1,
  root: {
    type: 'selector',
    children: [
      {
        type: 'sequence',
        name: 'upgrade when wood allows',
        children: [
          { type: 'condition', check: 'blackboard.equals', args: { key: 'city.upgrading', value: false } },
          { type: 'condition', check: 'blackboard.atLeast', args: { key: 'city.wood', value: 50 } },
          { type: 'action', action: 'upgrade_farm', args: {}, store: 'lastUpgrade' },
        ],
      },
      { type: 'decision', purpose: 'Decide what to gather next', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 },
    ],
  },
}

function createRuntime(model?: ModelAdapter, observeEveryStep = true) {
  const clock = new ManualClock(0)
  const transport = new SimulatedGameTransport({ clock, agents: ['a1'], upgradeDurationMs: 60_000 })
  const trace = new MemoryTraceSink(500)
  const runtime = new AgentRuntime({
    agentId: 'a1',
    transport,
    tree,
    observeEveryStep,
    visibility,
    quota: { dailyTotal: 100 },
    jitter: { minMs: 0, maxMs: 0 },
    clock,
    rng: new SeededRng(7),
    ids: new SequentialIds(),
    delay: async () => {},
    trace,
    ...(model === undefined ? {} : { decision: new DecisionEngine({ model, gameRules: 'Simulated farm.', timeoutSignal: () => new AbortController().signal }) }),
  })
  return { clock, transport, trace, runtime }
}

describe('AgentRuntime', () => {
  it('mirrors only visible fields, then settles an accepted upgrade through the pushed event', async () => {
    const { clock, transport, runtime } = createRuntime()
    await runtime.start()
    expect(runtime.blackboard.get('city.wood')).toBe(60)
    expect([...runtime.blackboard.keys()].some((key) => key.startsWith('intel.'))).toBe(false)

    expect((await runtime.step()).status).toBe('running')
    await runtime.settle()
    expect(runtime.ledger.open().map((entry) => entry.state)).toEqual(['accepted'])
    expect((await runtime.step()).status).toBe('running')

    clock.advance(60_000)
    transport.advance()
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.blackboard.get('lastUpgrade')).toEqual({ farmLevel: 2 })
    expect(runtime.status()).toMatchObject({ openIntents: 0, inbox: { size: 1 }, treeVersion: 1 })
  })

  it('falls back to the AI node and dispatches its validated proposal', async () => {
    const model = new ScriptedModelAdapter(() => ({
      text: 'Wood is short; gather wood.',
      toolCalls: [{ name: 'gather', arguments: { resource: 'wood' } }],
      malformedCalls: [],
      usage: { inputTokens: 800, outputTokens: 20, cachedInputTokens: 500 },
    }))
    const { clock, transport, runtime, trace } = createRuntime(model)
    await runtime.start()
    const agent = runtime.agent
    expect(agent?.session.id).toBe('a1')

    await runtime.step()
    await runtime.settle()
    clock.advance(60_000)
    transport.advance()
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.blackboard.get('city.wood')).toBe(10)
    expect(model.requests).toHaveLength(0)

    expect((await runtime.step()).status).toBe('running')
    await runtime.settle()
    expect(model.requests).toHaveLength(1)
    expect(model.requests[0]?.tools.map((tool) => tool.name)).toEqual(['gather'])
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.blackboard.get('city.wood')).toBe(35)
    expect(runtime.status().tokens).toEqual({ input: 800, output: 20, cachedInput: 500 })
    expect(trace.records().find((record) => record.name === 'decision.proposed')?.detail).toMatchObject({ proposals: ['gather'] })
    expect(runtime.agent).toBe(agent)
    const events = agent?.session.snapshotEvents()
    expect(events?.filter(event => event.type === 'turn/start')).toHaveLength(1)
    expect(events?.filter(event => event.type === 'tool/call').map(event => event.data.name)).toEqual(['gather'])
    expect(events?.at(-1)).toMatchObject({ type: 'turn/end', data: { reason: { kind: 'completed' } } })
    await runtime.stop()
    expect(runtime.agent).toBeUndefined()
  })

  it('cancels an obsolete turn and reuses the same Agent for the replacement tree', async () => {
    const pending = Promise.withResolvers<ModelResponse>()
    const started = Promise.withResolvers<AbortSignal>()
    const answer = { text: 'Gather.', toolCalls: [{ name: 'gather', arguments: { resource: 'wood' } }], malformedCalls: [] }
    let calls = 0
    const { runtime } = createRuntime({
      name: 'controlled',
      async complete(_input, signal) {
        calls += 1
        if (calls > 1) return answer
        started.resolve(signal)
        return pending.promise
      },
    })
    const root = { type: 'decision', purpose: 'Choose', tools: ['gather'], maxProposals: 1, timeoutMs: 1000 } as const
    await runtime.start()
    const agent = runtime.agent
    runtime.replaceTree({ ...tree, root, version: 2 })
    await runtime.step()
    const oldSignal = await started.promise
    runtime.replaceTree({ ...tree, root, version: 3 })
    expect(oldSignal.aborted).toBe(true)
    await runtime.settle()
    expect(runtime.status().openIntents).toBe(0)
    await runtime.step()
    await runtime.settle()
    pending.resolve(answer)
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.agent).toBe(agent)
    expect(runtime.blackboard.get('city.wood')).toBe(85)
    expect(calls).toBe(2)
    await runtime.stop()
  })

  it('runs an urgent turn in the same session, dropping the late answer and resuming with a fresh turn', async () => {
    const started = Promise.withResolvers<AbortSignal>()
    const obsolete = Promise.withResolvers<ModelResponse>()
    function gather(resource: string) {
      return { text: resource, toolCalls: [{ name: 'gather', arguments: { resource } }], malformedCalls: [] }
    }
    const requests: string[] = []
    const { runtime } = createRuntime({
      name: 'controlled',
      async complete(request, signal) {
        requests.push(request.user)
        if (requests.length > 1) return gather(requests.length === 2 ? 'food' : 'wood')
        started.resolve(signal)
        return obsolete.promise
      },
    })
    const decision = { type: 'decision', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 } as const
    runtime.replaceTree({ ...tree, root: { type: 'priority', children: [
      { type: 'task', priority: 0, child: { ...decision, purpose: 'Background turn' } },
      { type: 'task', priority: 10, when: [{ check: 'blackboard.exists', args: { key: 'urgent' } }],
        child: { ...decision, purpose: 'Urgent turn' } },
    ] } })
    await runtime.start()
    const agent = runtime.agent
    await runtime.step()
    const oldSignal = await started.promise
    runtime.blackboard.set('urgent', true)
    await runtime.step()
    expect(oldSignal.aborted).toBe(true)
    await runtime.settle()
    expect(requests[1]).toContain('Urgent turn')
    obsolete.resolve(gather('wood'))
    expect((await runtime.step()).status).toBe('running')
    expect(runtime.blackboard.get('city.wood')).toBe(60)
    await runtime.step()
    await runtime.settle()
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.agent).toBe(agent)
    expect(requests).toHaveLength(3)
    expect(requests[0]).toContain('Background turn')
    expect(requests[2]).toContain('Background turn')
    expect(runtime.recentActions.map(item => item.state)).toEqual(['succeeded', 'succeeded'])
    expect(runtime.blackboard.get('city.wood')).toBe(85)
    expect(runtime.status().decisions).toBe(2)
    await runtime.stop()
  })

  it('cancels a queued decision without aborting the protected turn that owns the session', async () => {
    const started = Promise.withResolvers<AbortSignal>()
    const pending = Promise.withResolvers<ModelResponse>()
    const answer = { text: 'Gather.', toolCalls: [{ name: 'gather', arguments: { resource: 'food' } }], malformedCalls: [] }
    const requests: string[] = []
    const { runtime } = createRuntime({
      name: 'controlled',
      async complete(request, signal) {
        requests.push(request.user)
        if (requests.length > 1) return answer
        started.resolve(signal)
        return pending.promise
      },
    })
    const decision = { type: 'decision', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 } as const
    runtime.replaceTree({ ...tree, root: { type: 'priority', maxConcurrent: 2, children: [
      { type: 'task', priority: 2, interruptible: false, child: { ...decision, purpose: 'Protected turn' } },
      { type: 'task', priority: 1, child: { ...decision, purpose: 'Queued turn' } },
      { type: 'task', priority: 3, when: [{ check: 'blackboard.exists', args: { key: 'urgent' } }],
        child: { type: 'set', key: 'handled', value: true } },
    ] } })
    await runtime.start()
    await runtime.step()
    const signal = await started.promise
    runtime.blackboard.set('urgent', true)
    await runtime.step()
    expect(runtime.blackboard.get('handled')).toBe(true)
    expect(signal.aborted).toBe(false)
    pending.resolve(answer)
    await runtime.settle()
    expect(requests).toHaveLength(1)
    expect(requests[0]).toContain('Protected turn')
    await runtime.step()
    await runtime.settle()
    expect((await runtime.step()).status).toBe('success')
    expect(requests).toHaveLength(2)
    expect(requests[1]).toContain('Queued turn')
    expect(runtime.recentActions.map(item => item.state)).toEqual(['succeeded', 'succeeded'])
    await runtime.stop()
  })

  it('can start a fresh session for the same identity after stopping', async () => {
    const model = new ScriptedModelAdapter(() => ({
      text: 'Gather.', toolCalls: [{ name: 'gather', arguments: { resource: 'food' } }], malformedCalls: [],
    }))
    const { runtime } = createRuntime(model)
    runtime.replaceTree({ ...tree, version: 2, root: { type: 'decision', purpose: 'Choose', tools: ['gather'], maxProposals: 1, timeoutMs: 1000 } })
    await runtime.start()
    const first = runtime.agent
    await expect(runtime.start()).rejects.toThrow('already running')
    await runtime.stop()
    await runtime.start()
    expect(runtime.agent).not.toBe(first)
    expect(runtime.agent?.session.id).toBe('a1')
    await runtime.step()
    await runtime.settle()
    expect((await runtime.step()).status).toBe('success')
    expect(model.requests).toHaveLength(1)
    await runtime.stop()
  })

  it('reports a decision node failure when no model is configured', async () => {
    const { runtime, trace } = createRuntime()
    await runtime.start()
    runtime.replaceTree({ ...tree, version: 2, root: { type: 'decision', purpose: 'anything', tools: ['gather'], maxProposals: 1, timeoutMs: 1000 } })
    expect((await runtime.step()).status).toBe('failure')
    expect(runtime.status().decisions).toBe(0)
    expect(runtime.agent?.session.snapshotEvents().filter(event => event.type === 'turn/start')).toEqual([])
    expect(trace.records().some((record) => record.name === 'node.failure' && record.detail['reason'] === 'no model is configured for decision nodes')).toBe(true)
    await runtime.stop()
  })

  it('shares one admission snapshot across concurrent decisions on a normal step', async () => {
    const model = new ScriptedModelAdapter(() => ({ text: 'Wait.', toolCalls: [], malformedCalls: [] }))
    const { runtime, transport } = createRuntime(model)
    await runtime.start()
    let reads = 0
    transport.snapshot = async agentId => ({ agentId, takenAt: 1, views: { city: { wood: ++reads } } })
    const child = { type: 'decision', purpose: 'Choose', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 } as const
    runtime.replaceTree({ ...tree, root: { type: 'priority', maxConcurrent: 2, children: [
      { type: 'task', priority: 0, child }, { type: 'task', priority: 0, child },
    ] } })
    await runtime.step()
    await runtime.settle()
    expect(reads).toBe(1)
    expect(model.requests).toHaveLength(2)
    expect(runtime.blackboard.get('city.wood')).toBe(1)
    await runtime.stop()
  })

  it('abandons a preempted observation even if the transport ignores cancellation', async () => {
    const model = new ScriptedModelAdapter(() => ({ text: 'Wait.', toolCalls: [], malformedCalls: [] }))
    const { runtime, transport } = createRuntime(model, false)
    await runtime.start()
    const read = Promise.withResolvers<Awaited<ReturnType<typeof transport.snapshot>>>()
    transport.snapshot = () => read.promise
    runtime.replaceTree({ ...tree, root: { type: 'priority', children: [
      { type: 'task', priority: 1, when: [{ check: 'blackboard.exists', args: { key: 'urgent' } }],
        child: { type: 'set', key: 'handled', value: true } },
      { type: 'task', priority: 0, child: { type: 'decision', purpose: 'Choose', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 } },
    ] } })
    await runtime.step()
    runtime.blackboard.set('urgent', true)
    await runtime.step()
    await runtime.settle()
    expect(runtime.blackboard.get('handled')).toBe(true)
    read.resolve({ agentId: 'a1', takenAt: 1, views: { city: { wood: 0 } } })
    await runtime.stop()
    expect(model.requests).toEqual([])
    expect(runtime.blackboard.get('city.wood')).toBe(60)
  })

  it('rejects a stale on-demand observation when concurrent decisions finish reading out of order', async () => {
    const model = new ScriptedModelAdapter(() => ({ text: 'Wait.', toolCalls: [], malformedCalls: [] }))
    const { runtime, transport } = createRuntime(model, false)
    await runtime.start()
    const first = Promise.withResolvers<Awaited<ReturnType<typeof transport.snapshot>>>()
    let reads = 0
    transport.snapshot = async agentId => ++reads === 1 ? first.promise : { agentId, takenAt: 2, views: { city: { wood: 1 } } }
    const child = { type: 'decision', purpose: 'Choose', tools: ['gather'], maxProposals: 1, timeoutMs: 5000 } as const
    runtime.replaceTree({ ...tree, root: { type: 'priority', maxConcurrent: 2, children: [
      { type: 'task', priority: 0, child }, { type: 'task', priority: 0, child },
    ] } })
    const completed = Promise.withResolvers<void>()
    runtime.onWake(() => completed.resolve())
    await runtime.step()
    await completed.promise
    first.resolve({ agentId: 'a1', takenAt: 1, views: { city: { wood: 99 } } })
    await runtime.settle()
    expect(model.requests).toHaveLength(2)
    expect(runtime.blackboard.get('city.wood')).toBe(1)
    expect(model.requests[1]?.user).not.toContain('"wood":99')
    await runtime.stop()
  })

  it('withdraws vanished observations before admission while preserving local keys', async () => {
    const { runtime, transport } = createRuntime()
    await runtime.start()
    expect(runtime.blackboard.has('city.wood')).toBe(true)
    runtime.blackboard.set('local', true)
    transport.snapshot = async agentId => ({ agentId, takenAt: 1, views: {} })
    runtime.replaceTree({ ...tree, root: { type: 'priority', children: [
      { type: 'task', priority: 2, when: [{ check: 'blackboard.exists', args: { key: 'city.wood' } }],
        child: { type: 'set', key: 'selected', value: 'stale' } },
      { type: 'task', priority: 1, when: [{ check: 'blackboard.exists', args: { key: 'local' } }],
        child: { type: 'set', key: 'selected', value: 'current' } },
    ] } })
    expect((await runtime.step()).status).toBe('success')
    expect(runtime.blackboard.has('city.wood')).toBe(false)
    expect(runtime.blackboard.get('selected')).toBe('current')
    await runtime.stop()
  })

  it('wakes the scheduler when a bounded transport leaves events pending', async () => {
    const { runtime, transport } = createRuntime()
    ;(transport as SimulatedGameTransport & { hasPendingEvents: () => boolean }).hasPendingEvents = () => true
    let wakeCount = 0
    runtime.onWake(() => {
      wakeCount += 1
    })
    await runtime.start()
    await runtime.step()
    expect(wakeCount).toBe(1)
    await runtime.settle()
    await runtime.stop()
  })
})
