/**
 * Responsibilities: Exercise proposal origins, public command evidence and settlement-driven tree progress.
 * Contracts: Two tools share a game-defined exclusive group. The server alone decides their actual effects.
 * Constraints: No network, wall clock, model credentials or game-specific runtime hooks.
 */
import { describe, expect, it, onTestFinished } from 'vitest'
import { TREE_FORMAT, type TreeDefinition } from '@game-agent/behavior-tree'
import type { ActionSpec, CommandReceipt, CommandStatus, GameIntent, RawGameEvent, ResourceCoordinator, ResourceOwnerLease, ResourceReservation, TransportAdapter } from '@game-agent/contracts'
import { DecisionEngine, ScriptedModelAdapter } from '@game-agent/decision'
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'
import { MemoryTraceSink } from '@game-agent/trace'
import { AgentRuntime } from '../src/index.ts'

const actions: ActionSpec[] = ['tune', 'listen'].map(name => ({
  name, description: name, parameters: { type: 'object', additionalProperties: false }, consumesResources: true,
  semantics: {
    preconditions: [{ view: 'radio', field: 'powered', op: 'eq', value: true }],
    costs: [{ resource: 'charge', amount: 3 }],
    effects: [{ view: 'radio', field: 'signal', op: 'delta', value: 10 }],
    expectedDurationMs: 40, exclusiveGroup: 'receiver', completion: 'either', completionEvents: ['locked'],
  },
}))

const tree: TreeDefinition = {
  format: TREE_FORMAT, id: 'radio', version: 1,
  root: { type: 'decision', purpose: 'Find a station', tools: ['tune', 'listen'], timeoutMs: 5000, maxProposals: 3, store: 'summary' },
}
const accepted = { kind: 'accepted', correlationId: 'server-private', expectedSettleAt: 40 } as const

async function setup(options: {
  send: (intent: GameIntent, signal?: AbortSignal) => CommandReceipt | Promise<CommandReceipt>
  delay?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  dailyTotal?: number
  query?: (id: string) => Promise<CommandStatus>
  catalog?: readonly ActionSpec[]
  calls?: string[] | ((user: string) => string[])
  recentActionLimit?: number
  powered?: boolean
  initialTree?: TreeDefinition
  resourceCoordinator?: ResourceCoordinator
  resourceOwner?: ResourceOwnerLease
}) {
  const clock = new ManualClock(0)
  const sent: GameIntent[] = []
  let listener: ((event: RawGameEvent) => void) | undefined
  const transport: TransportAdapter = {
    name: 'radio',
    capabilities: { honorsIdempotencyKey: false, deliversEvents: true, canPauseGameTime: false },
    async connect() {}, async close() {},
    async listActions() { return options.catalog ?? actions },
    async send(intent, signal) { sent.push(intent); return options.send(intent, signal) },
    async snapshot(agentId) { return { agentId, takenAt: clock.now(), views: { radio: { powered: options.powered ?? true, signal: 1 } } } },
    subscribe(callback) { listener = callback; return () => { listener = undefined } },
    ...(options.query === undefined ? {} : { queryCommand: options.query }),
  }
  const model = new ScriptedModelAdapter(request => ({
    text: 'Find a station.', malformedCalls: [],
    toolCalls: (typeof options.calls === 'function' ? options.calls(request.user) : options.calls ?? ['tune']).map(name => ({ name, arguments: {} })),
  }))
  const trace = new MemoryTraceSink(50)
  const runtime = new AgentRuntime({
    agentId: 'a1', tree: options.initialTree ?? tree, clock, transport,
    rng: new SeededRng(2), ids: new SequentialIds(), delay: options.delay ?? (async () => {}), trace,
    quota: options.dailyTotal === undefined ? {} : { dailyTotal: options.dailyTotal },
    jitter: { minMs: 0, maxMs: 0 }, recentActionLimit: options.recentActionLimit ?? 16,
    ledger: { graceMs: 0, graceRatio: 0, defaultSettleMs: 50 },
    visibility: {
      views: { radio: { fields: [{ path: 'powered' }, { path: 'signal' }] } },
      events: { locked: { fields: [{ path: 'frequency' }] } },
      actionResults: { tune: { fields: [{ path: 'signal', coarsen: { kind: 'bucket', size: 5 } }] } },
      budget: { maxStringLength: 32, maxArrayItems: 5, maxFieldsPerView: 5 },
    },
    decision: new DecisionEngine({ model, gameRules: 'Test receiver.' }),
    ...(options.resourceCoordinator === undefined ? {} : { resourceCoordinator: options.resourceCoordinator }),
    ...(options.resourceOwner === undefined ? {} : { resourceOwner: options.resourceOwner }),
  })
  await runtime.start()
  onTestFinished(() => runtime.stop())
  const step = async () => {
    const result = await runtime.step()
    await runtime.settle()
    return result.status
  }
  const emit = (settlement: 'succeeded' | 'failed', eventId = 'event-1', agentId = 'a1') => listener!({
    agentId, eventId, settlement, type: 'locked', correlationId: accepted.correlationId, occurredAt: clock.now(),
    fields: { frequency: 42, signal: 999, hidden: 'private-event' },
  })
  return { runtime, model, clock, sent, step, emit, trace }
}

function interruptibleTree(background: TreeDefinition['root'], urgent: TreeDefinition['root']): TreeDefinition {
  return {
    ...tree,
    root: { type: 'priority', children: [
      { type: 'task', priority: 0, name: 'background', child: background },
      { type: 'task', priority: 1, when: [{ check: 'blackboard.exists', args: { key: 'interrupt' } }], child: urgent },
    ] },
  }
}

describe('task interruption at the game boundary', () => {
  it('rejects direct owner-fenced runtime composition without dispatch-fence transport support', async () => {
    const coordinator: ResourceCoordinator = {
      reserve: async () => ({ granted: false as const, reason: 'unavailable' as const }),
      renew: async () => undefined,
      release: async () => {},
      commit: async () => {},
      recover: async () => undefined,
      inspect: async () => [],
    }
    const owner: ResourceOwnerLease = { agentId: 'a1', ownerId: 'host-a', epoch: 1, fencingToken: 1, leaseUntil: 1_000 }
    await expect(setup({ resourceCoordinator: coordinator, resourceOwner: owner, send: () => accepted })).rejects.toMatchObject({ code: 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED' })
  })

  it('holds shared action costs through acceptance and commits them on authoritative settlement', async () => {
    const calls: string[] = []
    const reservation: ResourceReservation = { reservationId: 'resource-1', agentId: 'a1', intentId: 'intent_1', costs: [{ resource: 'charge', amount: 3 }], fencingToken: 1, leaseUntil: 1_000 }
    const coordinator: ResourceCoordinator = {
      reserve: async () => { calls.push('reserve'); return { granted: true, reservation } },
      renew: async value => value,
      release: async () => { calls.push('release') },
      commit: async () => { calls.push('commit') },
      recover: async () => undefined,
      inspect: async () => [],
    }
    const { runtime, step, emit } = await setup({ resourceCoordinator: coordinator, send: () => accepted })
    await step()
    expect(calls).toEqual(['reserve'])
    expect(runtime.ledger.open().map(entry => entry.state)).toEqual(['accepted'])
    emit('succeeded')
    await step()
    expect(calls).toEqual(['reserve', 'commit'])
    expect(runtime.ledger.open()).toEqual([])
  })

  it('releases an unsent command before its replacement competes for the same group and quota', async () => {
    const delayed = Promise.withResolvers<void>()
    let delays = 0
    const { runtime, step, sent, trace } = await setup({
      initialTree: interruptibleTree({ type: 'action', action: 'tune' }, { type: 'action', action: 'listen' }),
      delay: async () => { if (++delays === 1) await delayed.promise },
      dailyTotal: 2,
      send: () => ({ kind: 'completed', outcome: {} }),
    })
    expect((await runtime.step()).status).toBe('running')
    expect(runtime.ledger.open().map(entry => entry.state)).toEqual(['recorded'])
    runtime.blackboard.set('interrupt', true)
    expect(await step()).toBe('running')
    expect(sent.map(intent => intent.action)).toEqual(['listen'])
    expect(runtime.recentActions[0]).toMatchObject({ action: 'tune', state: 'refused', code: 'CANCELLED' })
    delayed.resolve()
    expect(await runtime.step()).toEqual({ status: 'running', wakeAt: 0 })
    expect(await step()).toBe('running')
    expect(await step()).toBe('success')
    expect(runtime.ledger.open()).toEqual([])
    expect(sent.map(intent => intent.action)).toEqual(['listen', 'tune'])
    expect(trace.records().filter(item => item.detail['name'] === 'background').map(item => item.name))
      .toEqual(['task.started', 'task.suspended', 'task.resumed', 'task.success'])
  })

  it('preserves a send in flight and skips the rest of a preempted model batch', async () => {
    const sending = Promise.withResolvers<AbortSignal | undefined>()
    const receipt = Promise.withResolvers<CommandReceipt>()
    const { runtime, model, step, sent, emit } = await setup({
      initialTree: interruptibleTree(tree.root, { type: 'set', key: 'handled', value: true }),
      calls: ['tune', 'listen'],
      send: (_intent, signal) => { sending.resolve(signal); return receipt.promise },
    })
    await runtime.step()
    const signal = await sending.promise
    runtime.blackboard.set('interrupt', true)
    expect((await runtime.step()).status).toBe('running')
    expect(runtime.blackboard.get('handled')).toBe(true)
    expect(signal?.aborted).toBe(false)
    receipt.resolve(accepted)
    await runtime.settle()
    expect(await step()).toBe('running')
    emit('succeeded')
    expect(await step()).toBe('success')
    expect(sent.map(intent => intent.action)).toEqual(['tune'])
    expect(model.requests).toHaveLength(1)
    expect(runtime.blackboard.get('summary')).toMatchObject({
      dispatched: 1, succeeded: 1, results: [
        { action: 'tune', state: 'succeeded', intentId: sent[0]!.intentId },
        { action: 'listen', state: 'refused', code: 'CANCELLED', origin: { turn: 1, call: 2 } },
      ],
    })
  })

  it('discards an unfinished parallel branch without leaking a late send', async () => {
    const { runtime, step, sent } = await setup({
      initialTree: { ...tree, root: { type: 'parallel', successThreshold: 1, children: [
        { type: 'action', action: 'tune' }, { type: 'set', key: 'won', value: true },
      ] } },
      send: () => ({ kind: 'completed', outcome: {} }),
    })
    expect(await step()).toBe('success')
    expect(runtime.ledger.open()).toEqual([])
    expect(sent).toEqual([])
    expect(runtime.recentActions[0]).toMatchObject({ action: 'tune', state: 'refused', code: 'CANCELLED' })
  })
})

describe('action evidence', () => {
  it('joins the actual turn and call to a cropped result and feeds it into the next Agent turn', async () => {
    const { runtime, model, step, sent } = await setup({
      calls: ['not_offered', 'tune'],
      send: () => ({ kind: 'completed', outcome: { signal: 18, hidden: 'private-outcome' } }),
    })
    expect(await step()).toBe('running')
    expect(sent.map(item => item.action)).toEqual(['tune'])
    expect(model.requests[0]?.user).toContain('"costs":[{"resource":"charge","amount":3}]')
    expect(model.requests[0]?.user).toContain('"expectedDurationMs":40')
    expect(model.requests[0]?.user).toContain('"availability":"available"')
    expect(await step()).toBe('success')
    expect(runtime.blackboard.get('radio.signal')).toBe(1)
    expect(runtime.recentActions).toEqual([
      { via: 'validation', action: 'not_offered', code: 'NOT_OFFERED', state: 'refused', origin: { turn: 1, call: 1 }, at: 0, source: 'decision' },
      { via: 'receipt', action: 'tune', state: 'succeeded', origin: { turn: 1, call: 2 }, intentId: sent[0]!.intentId, at: 0, source: 'decision', fields: { signal: 15 } },
    ])
    const feedback = runtime.recentActions
    expect(runtime.blackboard.get('summary')).toMatchObject({ succeeded: 1, results: [feedback[1]] })
    await step()
    expect(model.requests[1]?.user).toContain(JSON.stringify(feedback))
    expect(model.requests[1]?.system).not.toContain(sent[0]!.intentId)
    const events = runtime.agent!.session.snapshotEvents()
    expect(events.filter(e => e.type === 'turn/start')).toHaveLength(2)
    expect(events.filter(e => e.type === 'tool/result')).toHaveLength(4)
    expect(JSON.stringify(events)).not.toContain('private-outcome')
  })

  it('lets the next decision change course based solely on confirmed rejection', async () => {
    const { step, model, sent, runtime } = await setup({
      calls: user => user.includes('"state":"rejected"') ? ['listen'] : ['tune'],
      send: intent => intent.action === 'tune'
        ? { kind: 'rejected', reason: 'private-denial' }
        : { kind: 'completed', outcome: { frequency: 12 } },
    })
    expect(await step()).toBe('running')
    expect(await step()).toBe('failure')
    expect(model.requests).toHaveLength(1)
    expect(await step()).toBe('running')
    expect(await step()).toBe('success')
    expect(model.requests).toHaveLength(2)
    expect(model.requests[1]?.user).not.toContain('private-denial')
    expect(sent.map(intent => intent.action)).toEqual(['tune', 'listen'])
    expect(runtime.recentActions.map(item => item.origin)).toEqual([{ turn: 1, call: 1 }, { turn: 2, call: 1 }])
  })

  it('never turns a rejected receipt or an uncertain send into success or a transport retry', async () => {
    const { runtime, model, step, sent } = await setup({
      calls: ['listen', 'tune'],
      send: intent => {
        if (intent.action === 'listen') return { kind: 'rejected', reason: 'private-rejection' }
        throw new Error('private-transport')
      },
    })
    await step()
    expect(await step()).toBe('failure')
    expect(runtime.recentActions.map(item => item.state)).toEqual(['rejected', 'in-doubt'])
    expect(runtime.blackboard.has('summary')).toBe(false)
    await step()
    expect(model.requests[1]?.user).toContain('"state":"in-doubt"')
    expect(model.requests[1]?.user).not.toContain('private-')
    expect(runtime.recentActions.at(-1)).toMatchObject({ state: 'refused', code: 'ACTION_CONFLICT' })
    expect(sent).toHaveLength(2)
  })

  it('reports semantic refusals without inventing an intent', async () => {
    const { runtime, model, step, sent } = await setup({ powered: false, send: () => accepted })
    await step()
    expect(await step()).toBe('failure')
    expect(model.requests[0]?.user).toContain('"availability":"PRECONDITION_UNMET"')
    expect(runtime.recentActions[0]).toMatchObject({ via: 'gateway', state: 'refused', code: 'PRECONDITION_UNMET' })
    expect(runtime.recentActions[0]).not.toHaveProperty('intentId')
    expect(sent).toEqual([])
  })

  it('waits for all pending commands and keeps settlement links after prompt eviction', async () => {
    const { runtime, model, step, emit, sent } = await setup({ send: () => accepted, calls: ['tune', 'listen'], recentActionLimit: 1 })
    await step()
    expect(await step()).toBe('running')
    expect(runtime.recentActions[0]?.code).toBe('ACTION_CONFLICT')
    expect(sent).toHaveLength(1)
    emit('succeeded', 'other', 'a2')
    expect(await step()).toBe('running')
    emit('succeeded')
    emit('failed', 'event-2')
    expect(await step()).toBe('success')
    expect(runtime.blackboard.get('summary')).toMatchObject({ succeeded: 1, results: [{ state: 'succeeded' }, { state: 'refused' }] })
    expect(runtime.recentActions).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({
      state: 'succeeded', via: 'event', origin: { turn: 1, call: 1 }, fields: { frequency: 42 }, intentId: sent[0]!.intentId,
    })
    await step()
    expect(model.requests[1]?.user).toContain('"settledIntentId":"' + sent[0]!.intentId + '"')
    expect(model.requests[1]?.user).not.toContain('private-event')
    expect(model.requests[1]?.user).not.toContain('server-private')
  })

  it('retains an accepted intent across tree replacement and delivers a late failure once', async () => {
    const { runtime, step, emit, model } = await setup({ send: () => accepted })
    await step()
    expect(runtime.recentActions[0]?.state).toBe('accepted')
    runtime.replaceTree({ ...tree, version: 2 })
    emit('failed')
    emit('failed')
    expect(runtime.recentActions).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({ state: 'failed', via: 'event', origin: { turn: 1, call: 1 } })
    await step()
    expect(model.requests[1]?.user).toContain('"state":"failed"')
    expect(model.requests[1]?.user).not.toContain('"state":"accepted"')
  })

  it('retries a failed status read, never the command, then supplies the visible query outcome', async () => {
    let queries = 0
    const { runtime, step, clock, sent } = await setup({
      send: () => accepted,
      async query() {
        queries += 1
        if (queries === 1) throw new Error('read interrupted')
        if (queries === 2) return { kind: 'pending', expectedSettleAt: 60 }
        return { kind: 'succeeded', outcome: { signal: 29, hidden: 'private-query' } }
      },
    })
    await step()
    clock.advance(41)
    await expect(step()).rejects.toThrow('read interrupted')
    expect(runtime.recentActions[0]?.state).toBe('overdue')
    expect(await step()).toBe('running')
    expect(runtime.recentActions[0]).toMatchObject({ state: 'accepted', via: 'query' })
    clock.advance(20)
    expect(await step()).toBe('success')
    expect(sent).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({ state: 'succeeded', via: 'query', fields: { signal: 25 }, origin: { turn: 1, call: 1 } })
    expect(JSON.stringify(runtime.blackboard.get('summary'))).not.toContain('private-query')
  })

  it('prefers a pushed settlement to a stale query response', async () => {
    const pending = Promise.withResolvers<CommandStatus>()
    const querying = Promise.withResolvers<void>()
    const { runtime, step, emit, clock } = await setup({
      send: () => accepted,
      async query() { querying.resolve(); return pending.promise },
    })
    await step()
    clock.advance(41)
    const result = step()
    await querying.promise
    emit('failed')
    pending.resolve({ kind: 'succeeded', outcome: { signal: 100 } })
    expect(await result).toBe('failure')
    expect(runtime.recentActions).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({ via: 'event', state: 'failed' })
  })

  it('binds a receipt before an immediate push and never recrops an event as a receipt', async () => {
    const { runtime, step, emit } = await setup({
      send() {
        queueMicrotask(() => queueMicrotask(() => emit('succeeded')))
        return accepted
      },
    })
    await step()
    expect(await step()).toBe('success')
    expect(runtime.recentActions).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({ via: 'event', origin: { turn: 1, call: 1 } })
    expect(runtime.recentActions[0]?.fields).toEqual({ frequency: 42 })
  })

  it('closes an overdue node without a query port and still matches a delayed push after restart', async () => {
    const { runtime, step, emit, clock, sent } = await setup({ send: () => accepted })
    await step()
    clock.advance(41)
    expect(await step()).toBe('failure')
    expect(runtime.recentActions[0]?.state).toBe('overdue')
    expect(runtime.ledger.open()).toHaveLength(1)
    await runtime.stop()
    await runtime.start()
    emit('succeeded')
    expect(runtime.recentActions).toHaveLength(1)
    expect(runtime.recentActions[0]).toMatchObject({ state: 'succeeded', intentId: sent[0]!.intentId })
    expect(runtime.recentActions[0]).not.toHaveProperty('origin')
    expect(runtime.ledger.open()).toEqual([])
  })

  it('reconciles other commands even if the first status query fails', async () => {
    const { runtime, step, clock, sent } = await setup({
      calls: ['tune', 'listen'], catalog: actions.map(action => ({ ...action, semantics: { completion: 'deferred' } })),
      send: intent => ({ ...accepted, correlationId: intent.action }),
      async query(id) {
        if (id === 'tune') throw new Error('status unavailable')
        return { kind: 'succeeded', outcome: { signal: 100 } }
      },
    })
    await step()
    clock.advance(41)
    await expect(step()).rejects.toThrow('status unavailable')
    expect(runtime.recentActions.map(record => record.state)).toEqual(['overdue', 'succeeded'])
    expect(runtime.ledger.open().map(entry => entry.intent.intentId)).toEqual([sent[0]!.intentId])
  })

  it('keeps evidence independent of mutable rule output and inbox fields', async () => {
    const { runtime, step, emit } = await setup({
      initialTree: { ...tree, root: { type: 'action', action: 'tune', args: {}, store: 'result' } },
      send: () => accepted,
    })
    await step()
    emit('succeeded')
    expect(await step()).toBe('success')
    const output = runtime.blackboard.get('result') as { frequency: number }
    output.frequency = 7
    expect(runtime.inbox.readAfter(0)[0]?.event.fields).toEqual({ frequency: 42 })
    runtime.inbox.readAfter(0)[0]!.event.fields['frequency'] = 12
    expect(runtime.recentActions[0]?.fields).toEqual({ frequency: 42 })
  })

  it('keeps private receipt data out of tree storage and the next model request by default', async () => {
    const { runtime, step, model } = await setup({
      initialTree: { ...tree, root: { type: 'action', action: 'listen', args: {}, store: 'result' } },
      send: () => ({ kind: 'completed', outcome: { token: 'private-receipt' } }),
    })
    await step()
    expect(await step()).toBe('success')
    expect(runtime.blackboard.get('result')).toBeNull()
    expect(runtime.recentActions[0]).toMatchObject({ source: 'tree', state: 'succeeded' })
    runtime.replaceTree({ ...tree, version: 2 })
    await step()
    expect(model.requests[0]?.user).toContain('"source":"tree"')
    expect(model.requests[0]?.user).not.toContain('private-receipt')
  })
})
