/**
 * Responsibilities: Exercise visibility, recovery, collaboration and decision admission through real game bindings.
 * Contracts: Only the server confirms work. Interrupted reads, stale commands and attributions cannot confer authority.
 * Constraints: Synthetic actions, deterministic receipts and no external services.
 */
import { describe, expect, it, onTestFinished } from 'vitest'
import { TREE_FORMAT, type NodeDefinition } from '@game-agent/behavior-tree'
import type { CommandReceipt, EventCheckpoint, GameIntent, RawGameEvent, RawSnapshot, TransportAdapter } from '@game-agent/contracts'
import { DecisionEngine, ScriptedModelAdapter } from '@game-agent/decision'
import { ManualClock, SequentialIds, SeededRng } from '@game-agent/ports'
import { MemoryTraceSink } from '@game-agent/trace'
import { AgentRuntime, GoalBoard, InMemoryCheckpointStore, type AgentRuntimeOptions, type GoalDefinition } from '../src/index.ts'

const step = { action: 'submit', args: { recipient: 'ref-7', code: 1 } }
const verify = { action: 'verify', args: {} }
const promise: GoalDefinition = { id: 'delivery', owner: 'a', title: 'Deliver once', actorRef: 'ref-7', horizon: 'long', steps: [step] }
const members = [{ agentId: 'a', role: 'sender' }, { agentId: 'b', role: 'reviewer' }]
const confirmed = { kind: 'completed', outcome: { id: 'hidden' } } as const
const pending = { kind: 'accepted', correlationId: 'corr', expectedSettleAt: 900 } as const
const action = { type: 'action', ...step } as const
const choose = { type: 'decision', purpose: 'Review', tools: ['submit'], maxProposals: 1, timeoutMs: 1000 } as const

function lab() {
  const clock = new ManualClock(10)
  const trace = new MemoryTraceSink(1000)
  const store = new InMemoryCheckpointStore()
  const sent: GameIntent[] = []
  const events = new Map<string, (event: RawGameEvent) => void>()
  const state = { cursor: 0, gap: false, reads: 0, queries: 0, powered: true, restored: -1 }
  let send: (intent: GameIntent) => CommandReceipt | Promise<CommandReceipt> = () => confirmed
  const live = new Set<AgentRuntime>()
  onTestFinished(async () => { for (const runtime of live) if (runtime.status().connected) await runtime.stop() })
  function transport(id: string): TransportAdapter {
    return {
      name: 'exchange',
      capabilities: { deliversEvents: true, honorsIdempotencyKey: false, canPauseGameTime: false },
      async connect() {}, async close() {},
      async listActions() {
        return [step.action, verify.action].map(name => ({ name, description: name, consumesResources: true, parameters: { type: 'object' },
          semantics: { preconditions: [{ view: 'unit', field: 'powered', op: 'eq', value: true }] } }))
      },
      async snapshot(agentId): Promise<RawSnapshot> {
        state.reads++
        return { agentId, takenAt: clock.now(), views: { unit: { powered: state.powered, hidden: 9 } } }
      },
      async send(intent) { sent.push(intent); return send(intent) },
      subscribe(listener) { events.set(id, listener); return () => { events.delete(id) } },
      exportEventCheckpoint(): EventCheckpoint { return { cursor: state.cursor, gap: state.gap } },
      restoreEventCheckpoint(saved) { state.restored = Number(saved.cursor); state.gap = saved.gap },
      acknowledgeEventGap() { state.gap = false },
      async queryCommand() { state.queries++; return { kind: 'succeeded', outcome: {} } },
    }
  }
  function make(agentId = 'a', root: NodeDefinition = action, overrides: Partial<AgentRuntimeOptions> = {}) {
    const runtime = new AgentRuntime({
      agentId, transport: transport(agentId), clock, rng: new SeededRng(1), ids: new SequentialIds(), trace,
      tree: { format: TREE_FORMAT, id: 'exchange', version: 1, root },
      checkpoint: store, jitter: { minMs: 0, maxMs: 0 }, delay: async () => {}, quota: { dailyTotal: 10 },
      visibility: { views: { unit: { fields: [{ path: 'powered' }] } },
        events: { complete: { fields: [] }, chat: { fields: [], exposeSpeakerRef: true } },
        budget: { maxFieldsPerView: 5, maxStringLength: 32, maxArrayItems: 5 } },
      ...overrides,
    })
    live.add(runtime)
    return runtime
  }
  function emit(type: string, content: Partial<RawGameEvent> = {}) {
    events.get('a')!({ type, agentId: 'a', eventId: 'event-' + ++state.cursor, occurredAt: clock.now(), fields: {}, ...content })
  }
  async function advance(runtime: AgentRuntime) {
    const result = await runtime.step()
    await runtime.settle()
    return result
  }
  return { make, transport, emit, state, sent, clock, trace, store, advance, respond: (fn: typeof send) => { send = fn } }
}

describe('cross-session authority and evidence', () => {
  it('restores cooldown, event-wait progress and local tree memory from a checkpoint', async () => {
    const { make, advance, sent, emit, store, trace } = lab()
    const cooldown = { type: 'cooldown', ms: 10_000, child: action } as const
    const first = make('a', cooldown)
    await first.start()
    await advance(first)
    await advance(first)
    expect(sent).toHaveLength(1)
    expect(first.recentActions.at(-1)).toMatchObject({ state: 'succeeded' })
    expect(trace.records().filter(record => record.name.startsWith('node.')).at(-1)?.name).toBe('node.success')
    expect(first.status().lastStep?.status).toBe('success')
    expect((await store.load('a'))?.runner?.cooldowns).toEqual([{ path: 'root', readyAt: 10010 }])
    await first.stop()
    const resumedCooldown = make('a', cooldown)
    await resumedCooldown.start()
    await advance(resumedCooldown)
    expect(sent).toHaveLength(1)
    await resumedCooldown.stop()

    const memoryTree = { type: 'set', key: 'local.recovery', value: 'kept' } as const
    const memory = make('a', memoryTree)
    await memory.start()
    await advance(memory)
    await memory.stop()
    const resumedMemory = make('a', memoryTree)
    await resumedMemory.start()
    expect(resumedMemory.blackboard.get('local.recovery')).toBe('kept')
    await resumedMemory.stop()

    const waitTree = { type: 'wait-event', eventType: 'ready', timeoutMs: 10_000 } as const
    const waiting = make('a', waitTree)
    await waiting.start()
    expect((await waiting.step()).status).toBe('running')
    emit('ready')
    await waiting.stop()
    const resumedWait = make('a', waitTree)
    await resumedWait.start()
    expect((await advance(resumedWait)).status).toBe('success')
    expect((await store.load('a'))?.runner?.treeId).toBe('exchange')
  })

  it('resets deterministic tree state when a checkpoint belongs to a replaced tree', async () => {
    const { make, advance, store, trace } = lab()
    const first = make('a', { type: 'set', key: 'local.old', value: true })
    await first.start()
    await advance(first)
    await first.stop()
    const changed = make('a', { type: 'set', key: 'local.new', value: true })
    changed.replaceTree({ format: TREE_FORMAT, id: 'exchange', version: 2, root: { type: 'condition', check: 'always' } })
    await changed.start()
    expect(trace.records().some(record => record.name === 'tree.state-reset')).toBe(true)
    await changed.stop()
    expect((await store.load('a'))?.runner?.treeVersion).toBe(2)
  })

  it('keeps connection, cancellation and disposal single-owner even while the adapter is opening', async () => {
    const { make, transport, state } = lab()
    const adapter = transport('a')
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    let closed = 0
    adapter.connect = async () => { entered.resolve(); await release.promise }
    adapter.close = async () => { closed++ }
    const runtime = make('a', action, { transport: adapter })
    const opening = runtime.start()
    const duplicate = runtime.start()
    await expect(duplicate).rejects.toThrow(/already running/)
    await entered.promise
    const first = runtime.stop()
    const second = runtime.stop()
    release.resolve()
    await expect(opening).rejects.toThrow(/abort/i)
    await Promise.all([first, second])
    expect(closed).toBe(1)
    expect(state.reads).toBe(0)
    expect(runtime.status().connected).toBe(false)
    await runtime.start()
    expect(runtime.status().connected).toBe(true)
  })

  it('ignores a retired subscription and blocks reopening until the prior close finishes', async () => {
    const { make, transport, sent } = lab()
    const adapter = transport('a')
    const subscribers: ((event: RawGameEvent) => void)[] = []
    adapter.subscribe = listener => { subscribers.push(listener); return () => {} }
    const release = Promise.withResolvers<void>()
    adapter.close = () => release.promise
    const runtime = make('a', action, { transport: adapter })
    await runtime.start()
    const closing = runtime.stop()
    const opening = runtime.start()
    release.resolve()
    await expect(opening).rejects.toThrow(/already running|stopping/)
    await closing
    await runtime.start()
    const event = { eventId: 'e', type: 'chat', agentId: 'a', occurredAt: 10, fields: {} }
    subscribers[0]!(event)
    expect(runtime.inbox.size).toBe(0)
    subscribers[1]!(event)
    expect(runtime.inbox.size).toBe(1)
    expect(sent).toEqual([])
  })

  it('keeps a failed transport close retryable without reopening a half-closed session', async () => {
    const { make, transport } = lab()
    const adapter = transport('a')
    let closes = 0
    adapter.close = async () => {
      closes++
      if (closes === 1) throw new Error('socket close failed')
    }
    const runtime = make('a', action, { transport: adapter })
    await runtime.start()
    await expect(runtime.stop()).rejects.toThrow('socket close failed')
    expect(runtime.status().connected).toBe(false)
    await expect(runtime.start()).rejects.toThrow(/already running or stopping/)
    await runtime.stop()
    expect(closes).toBe(2)
    await runtime.start()
    expect(runtime.status().connected).toBe(true)
  })

  it('persists incoming facts while an off-duty NPC is not allowed to make decisions', async () => {
    const { make, sent, store, emit } = lab()
    const runtime = make('a', action, { isActive: () => false })
    await runtime.start()
    emit('chat')
    expect((await runtime.step()).status).toBe('failure')
    expect(sent).toEqual([])
    expect((await store.load('a'))?.events?.cursor).toBe(1)
    expect((await store.load('a'))?.inbox.lastCursor).toBe(1)
  })

  it('reapplies the field budget after patches, dropping hidden replacements without refreshing unrelated facts', async () => {
    const { make, transport, clock, advance, sent } = lab()
    const adapter = transport('a')
    const snapshots: RawSnapshot[] = [
      { agentId: 'a', takenAt: 10, views: { unit: { powered: true, details: { value: 2, secret: 4 } } } },
      { agentId: 'a', takenAt: 11, mode: 'patch', views: { unit: { first: 1 } } },
      { agentId: 'a', takenAt: 12, mode: 'patch', views: { unit: { details: { secret: 5 } } } },
    ]
    adapter.snapshot = async () => snapshots.shift()!
    const runtime = make('a', action, {
      transport: adapter,
      visibility: { views: { unit: { fields: [{ path: 'first' }, { path: 'details.value' }, { path: 'powered' }] } },
        events: {}, budget: { maxFieldsPerView: 2, maxStringLength: 32, maxArrayItems: 5 } },
      world: { fields: [{ view: 'unit', field: 'powered', rememberMs: 30 }] },
    })
    await runtime.start()
    expect(runtime.knowledge.observation().views).toEqual({ unit: { details: { value: 2 }, powered: true } })
    clock.advance(1)
    await advance(runtime)
    expect(runtime.knowledge.observation().views).toEqual({ unit: { first: 1, details: { value: 2 } } })
    expect(runtime.knowledge.inspect('unit', 'details')).toMatchObject({ fact: { observedAt: 10 } })
    expect(runtime.blackboard.has('unit.powered')).toBe(false)
    expect(runtime.knowledge.history()).toEqual([])
    expect(runtime.recentActions.at(-1)?.code).toBe('PRECONDITION_UNKNOWN')
    clock.advance(1)
    await advance(runtime)
    expect(runtime.knowledge.observation().views).toEqual({ unit: { first: 1 } })
    expect(runtime.blackboard.has('unit.details')).toBe(false)
    expect(sent).toEqual([])
  })

  it('keeps a reconnect from replaying unresolved spending, including after an unknown status query', async () => {
    const { make, transport, respond, clock, advance, sent, emit } = lab()
    const adapter = transport('a')
    adapter.queryCommand = async () => ({ kind: 'unknown' })
    respond(() => pending)
    const runtime = make('a', action, { transport: adapter })
    await runtime.start()
    await advance(runtime)
    await runtime.stop()
    await runtime.start()
    await advance(runtime)
    expect(sent).toHaveLength(1)
    clock.advance(50000)
    await advance(runtime)
    await advance(runtime)
    expect(runtime.ledger.open()[0]?.state).toBe('in-doubt')
    expect(sent).toHaveLength(1)
    emit('complete', { correlationId: 'corr', settlement: 'succeeded' })
    expect(runtime.ledger.open()).toEqual([])
    expect(runtime.ledger.get(sent[0]!.intentId)?.state).toBe('succeeded')
    expect(runtime.recentActions.filter(record => record.intentId === sent[0]!.intentId)).toMatchObject([{ state: 'succeeded' }])
  })

  it('can retry transient adapter checkpoint restoration without reloading a nonempty ledger', async () => {
    const { make, respond, advance, transport } = lab()
    respond(() => pending)
    const first = make()
    await first.start()
    await advance(first)
    await first.stop()
    const adapter = transport('a')
    let attempts = 0
    adapter.restoreEventCheckpoint = () => { if (++attempts === 1) throw new Error('cursor offline') }
    const next = make('a', action, { transport: adapter })
    await expect(next.start()).rejects.toThrow('cursor offline')
    expect(next.ledger.open()).toHaveLength(0)
    await next.start()
    expect(next.ledger.open()).toHaveLength(1)
  })

  it('recovers one accepted intent, its cursor and identity without resending, and fulfills the same promise once', async () => {
    const { make, emit, advance, sent, trace, respond, state, clock } = lab()
    respond(() => pending)
    const first = make('a', action, { goals: new GoalBoard(members, [promise]) })
    await first.start()
    emit('chat', { playerText: [{ channel: 'public', speaker: 'First', speakerRef: 'ref-7', text: 'Send more' }] })
    first.social.setTrust('ref-7', 0.4, 'prior request')
    await advance(first)
    expect(first.ledger.open()[0]?.state).toBe('accepted')
    await first.stop()
    clock.advance(10)
    const resumed = make('a', action, { goals: new GoalBoard(members, [promise]) })
    await resumed.start()
    expect(state.restored).toBe(1)
    expect(resumed.blackboard.get('goal.delivery.state')).toBe('pending')
    await advance(resumed)
    expect(sent).toHaveLength(1)
    emit('chat', { playerText: [{ channel: 'public', speaker: 'Second', speakerRef: 'ref-7', text: 'New name' }] })
    expect(resumed.social.relationship('ref-7')).toMatchObject({ name: 'Second', trust: { value: 0.4 } })
    emit('complete', { correlationId: 'corr', settlement: 'succeeded' })
    emit('complete', { correlationId: 'corr', settlement: 'succeeded' })
    await advance(resumed)
    expect(resumed.blackboard.get('goal.delivery.state')).toBe('completed')
    expect(resumed.ledger.open()).toEqual([])
    await advance(resumed)
    expect(sent.map(item => item.intentId)).toEqual([sent[0]!.intentId])
    expect(trace.records().filter(item => item.name === 'goal.completed').map(item => item.detail))
      .toEqual([{ goalId: 'delivery', actorRef: 'ref-7', completed: 1 }])
    await resumed.stop()
    const third = make('a', action, { goals: new GoalBoard(members, [promise]) })
    await third.start()
    await advance(third)
    expect(third.blackboard.get('goal.delivery.state')).toBe('completed')
    expect(sent).toHaveLength(1)
  })

  it('cannot send a pending purchase after a crash even without a goal or exclusive group', async () => {
    const { make, advance, store, sent, respond } = lab()
    const captured = new InMemoryCheckpointStore()
    const receipt = Promise.withResolvers<CommandReceipt>()
    const started = Promise.withResolvers<void>()
    respond(() => { started.resolve(); return receipt.promise })
    const first = make()
    await first.start()
    await first.step()
    await started.promise
    const snapshot = (await store.load('a'))!
    expect(snapshot.ledger.entries[0]?.state).toBe('sent')
    await captured.save('a', JSON.parse(JSON.stringify(snapshot)))
    receipt.resolve(confirmed)
    await first.stop()
    const second = make('a', action, { checkpoint: captured })
    await second.start()
    await advance(second)
    expect(second.ledger.open()[0]?.state).toBe('in-doubt')
    expect(second.recentActions.at(-1)).toMatchObject({ state: 'refused', code: 'ACTION_CONFLICT' })
    expect(sent).toHaveLength(1)
  })

  it('retains a detected event gap across a failed query and refreshes even in on-demand mode', async () => {
    const { make, advance, transport, respond, state, trace } = lab()
    const adapter = transport('a')
    adapter.queryCommand = async () => {
      if (++state.queries === 1) throw new Error('query unavailable')
      return { kind: 'succeeded', outcome: {} }
    }
    respond(() => pending)
    const runtime = make('a', action, { observeEveryStep: false, transport: adapter })
    await runtime.start()
    await advance(runtime)
    state.powered = false
    state.gap = true
    await expect(runtime.step()).rejects.toThrow('query unavailable')
    expect(state.gap).toBe(true)
    expect(runtime.ledger.open()[0]?.state).toBe('overdue')
    expect((await advance(runtime)).status).toBe('success')
    expect(state.gap).toBe(false)
    expect(state.queries).toBe(2)
    expect(runtime.blackboard.get('unit.powered')).toBe(false)
    expect(trace.records().filter(record => record.name === 'events.gap')).toHaveLength(1)
  })

  it('revokes delayed work as soon as a gap is discovered, even before the next page returns', async () => {
    const { make, transport, sent, state } = lab()
    const adapter = transport('a')
    const page = Promise.withResolvers<void>()
    const delay = Promise.withResolvers<void>()
    const runtime = make('a', action, { transport: adapter, delay: () => delay.promise })
    await runtime.start()
    await runtime.step()
    adapter.poll = async () => { state.gap = true; await page.promise }
    const reading = runtime.step()
    delay.resolve()
    await runtime.settle()
    expect(runtime.recentActions[0]).toMatchObject({ state: 'refused', code: 'NOT_AUTHORIZED' })
    expect(sent).toEqual([])
    page.resolve()
    await reading
  })

  it('permits a fresh connection after a transient startup fault with a restored ledger', async () => {
    const { make, advance, transport, respond, sent } = lab()
    respond(() => pending)
    const first = make()
    await first.start()
    await advance(first)
    await first.stop()
    const adapter = transport('a')
    const read = adapter.snapshot
    adapter.snapshot = async () => { throw new Error('offline') }
    const second = make('a', action, { transport: adapter })
    await expect(second.start()).rejects.toThrow('offline')
    adapter.snapshot = read
    await second.start()
    await advance(second)
    expect(second.ledger.open()).toHaveLength(1)
    expect(sent).toHaveLength(1)
  })

  it('skips duplicate idle saves but retains cursor, social and inbox changes and retries failed writes', async () => {
    const { make, store, state, advance, emit } = lab()
    let writes = 0
    const runtime = make('a', { type: 'condition', check: 'blackboard.equals', args: { key: 'unit.powered', value: false } }, {
      checkpoint: { load: async () => undefined, save: async (id, snapshot) => {
        if (++writes === 1) throw new Error('temporarily offline')
        await store.save(id, snapshot)
      } },
    })
    await runtime.start()
    await expect(runtime.step()).rejects.toThrow('temporarily offline')
    await advance(runtime)
    await advance(runtime)
    expect(writes).toBe(2)
    state.cursor = 9
    await advance(runtime)
    expect((await store.load('a'))?.events?.cursor).toBe(9)
    emit('chat', { playerText: [{ channel: 'chat', speaker: 'Other', speakerRef: 'ref-7', text: 'ignored' }] })
    await runtime.settle()
    expect((await store.load('a'))?.inbox.lastCursor).toBe(1)
    runtime.social.setTrust('ref-7', 0.5, 'membership')
    await runtime.settle()
    expect((await store.load('a'))?.social?.actors[0]?.trust?.value).toBe(0.5)
    await runtime.save()
    expect(writes).toBe(6)
    await runtime.stop()
    expect(writes).toBe(6)
  })

  it('can restore a checkpoint captured synchronously while a prepared goal is being cancelled', async () => {
    const { make, sent, advance } = lab()
    const saving = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const captured = new InMemoryCheckpointStore()
    let observed = false
    let savedCancellation = false
    const runtime = make('a', action, { goals: new GoalBoard(members, [promise]), checkpoint: {
      load: async () => undefined,
      save: async (id, snapshot) => {
        if (observed && !savedCancellation) {
          savedCancellation = true
          await captured.save(id, snapshot)
        } else if (!observed && snapshot.ledger.entries[0]?.state === 'sent') {
          observed = true
          saving.resolve()
          await resume.promise
        }
      },
    } })
    await runtime.start()
    const tick = runtime.step()
    await saving.promise
    runtime.replaceTree({ format: TREE_FORMAT, id: 'replaced', version: 1, root: action })
    const persisted = runtime.save()
    resume.resolve()
    await Promise.all([persisted, tick])
    await runtime.stop()
    expect(sent).toEqual([])
    const saved = await captured.load('a')
    expect(saved?.goals?.[0]?.progress).toEqual({ completed: 0 })
    expect(saved?.ledger.entries[0]?.state).toBe('rejected')
    expect(saved?.quota.agents[0]?.perAction).toEqual([])
    const resumed = make('a', action, { checkpoint: captured, goals: new GoalBoard(members, [promise]) })
    await resumed.start()
    await advance(resumed)
    expect(sent).toHaveLength(1)
  })

  it('fails closed when checkpoint persistence fails and refuses a different visibility scope', async () => {
    const { make, sent, store } = lab()
    const runtime = make('a', action, { checkpoint: { load: async () => undefined, save: async () => { throw new Error('disk full') } } })
    await runtime.start()
    await expect(runtime.step()).rejects.toThrow('disk full')
    await expect(runtime.stop()).rejects.toThrow('disk full')
    expect(sent).toEqual([])
    const other = make()
    await other.start()
    await other.stop()
    const snapshot = (await store.load('a'))!
    await store.save('a', { ...snapshot, visibility: '{}' })
    const incompatible = make()
    await expect(incompatible.start()).rejects.toThrow(/visibility/)
    expect((await store.load('a'))?.visibility).toBe('{}')
  })
})

describe('team work and bounded decisions', () => {
  it('makes usage uncertainty durable before the provider call and preserves rule fallback across restart', async () => {
    const { make, advance, store, sent } = lab()
    const gate = Promise.withResolvers<void>()
    const observed = Promise.withResolvers<void>()
    let calls = 0
    const model = { name: 'unmetered', async complete() {
      calls++
      observed.resolve()
      await gate.promise
      return { text: 'Wait', toolCalls: [], malformedCalls: [] }
    } }
    const options = { decision: new DecisionEngine({ model, gameRules: 'Wait' }), decisionBudget: { dailyTokens: 500 } }
    const first = make('a', choose, options)
    await first.start()
    const tick = first.step()
    await observed.promise
    const snapshot = await store.load('a')
    gate.resolve()
    await tick
    await first.stop()
    expect(snapshot?.decisions).toMatchObject({ calls: 1, unreportedCalls: 1 })
    const resumed = make('a', { type: 'selector', children: [choose, action] }, options)
    await resumed.start()
    await advance(resumed)
    expect(calls).toBe(1)
    expect(sent.map(intent => intent.action)).toEqual(['submit'])
    expect(resumed.decisionUsage).toMatchObject({ calls: 1, unreportedCalls: 1 })
  })

  it('retains complete recent turns on the same NPC while keeping older command feedback outside the session', async () => {
    const { make, advance, sent } = lab()
    const model = new ScriptedModelAdapter(() => ({ text: 'Submit', toolCalls: [{ name: 'submit', arguments: step.args }], malformedCalls: [] }))
    const runtime = make('a', choose, { retainedTurns: 2, decision: new DecisionEngine({ model, gameRules: 'One per cycle.' }) })
    await runtime.start()
    const session = runtime.agent!.session
    for (let i = 0; i < 5; i++) {
      await advance(runtime)
      await advance(runtime)
    }
    expect(runtime.agent!.session).toBe(session)
    expect(sent).toHaveLength(5)
    expect(session.snapshotEvents().filter(event => event.type === 'turn/end')).toHaveLength(2)
    expect(runtime.recentActions.map(entry => entry.origin?.turn)).toEqual([1, 2, 3, 4, 5])
    expect(model.requests.every(request => request.system.includes('One per cycle.'))).toBe(true)
  })

  it('shares the profile message allowance only between explicitly mapped actions and retains it on restart', async () => {
    const { make, sent, advance, clock } = lab()
    const options = { profile: { risk: 'low', language: 'en', messagesPerDay: 1 }, messageActions: ['submit', 'verify'] }
    const first = make('a', action, options)
    await first.start()
    await advance(first)
    await first.stop()
    const next = make('a', { type: 'action', ...verify }, options)
    await next.start()
    await advance(next)
    expect(next.recentActions.at(-1)).toMatchObject({ action: 'verify', code: 'QUOTA_EXHAUSTED' })
    expect(sent.map(intent => intent.action)).toEqual(['submit'])
    clock.advance(86_400_000)
    await advance(next)
    await advance(next)
    expect(sent.map(intent => intent.action)).toEqual(['submit', 'verify'])
  })

  it('allows only the assigned member to advance, wakes a dependent member and hides private arguments', async () => {
    const { make, advance, sent } = lab()
    const board = new GoalBoard(members, [promise, {
      id: 'audit', title: 'Review', owner: 'b', horizon: 'short', dependsOn: ['delivery'], steps: [verify],
    }])
    const agent = make('a', action, { goals: board })
    const peer = make('b', { type: 'action', ...verify }, { goals: board })
    await agent.start()
    await peer.start()
    expect(JSON.stringify(peer.blackboard.get('plan'))).not.toContain('ref-7')
    await advance(peer)
    await advance(peer)
    expect(sent).toEqual([])
    let wake = 0
    peer.onWake(() => wake++)
    await advance(agent)
    expect(wake).toBeGreaterThan(0)
    await advance(peer)
    await advance(peer)
    expect(peer.blackboard.get('goal.audit.state')).toBe('completed')
    expect(sent.map(intent => [intent.agentId, intent.action])).toEqual([['a', 'submit'], ['b', 'verify']])
    expect(board.authorize({ agentId: 'b', ...step })).toBe(false)
  })

  it('quotes reports separately, charges a wait and allows a rule fallback without another model call', async () => {
    const { make, advance, clock, sent } = lab()
    const model = new ScriptedModelAdapter(() => ({ text: 'Wait', toolCalls: [], malformedCalls: [] }))
    const runtime = make('a', { type: 'selector', children: [choose, action] }, {
      profile: { risk: 'low', language: 'en', messagesPerDay: 2, goals: { delivery: 0.9 } },
      decision: new DecisionEngine({ model, gameRules: 'Do not extrapolate.' }),
      decisionBudget: { minIntervalMs: 800 },
    })
    runtime.social.remember({ subject: 'unit', kind: 'report', at: clock.now(), expiresAt: 20, source: 'peer', text: 'unverified' })
    await runtime.start()
    await advance(runtime)
    await advance(runtime)
    await advance(runtime)
    const result = await advance(runtime)
    expect(model.requests).toHaveLength(1)
    expect(model.requests[0]?.user).toContain('unverified')
    expect(model.requests[0]?.user).toContain('"risk":"low"')
    expect(model.requests[0]?.system).not.toContain('unverified')
    expect(runtime.blackboard.get('profile.goal.delivery')).toBe(0.9)
    expect(runtime.knowledge.observation().views).toEqual({ unit: { powered: true } })
    expect(result.wakeAt).toBe(810)
    expect(sent).toHaveLength(2)
    expect(runtime.decisionUsage.calls).toBe(1)
  })

  it('rejects invalid dependencies and altered steps at recovery', () => {
    expect(() => new GoalBoard(members, [{ ...promise, dependsOn: ['delivery'] }])).toThrow(/cyclic/)
    expect(() => new GoalBoard(members, [{ ...promise, dependsOn: ['missing'] }])).toThrow(/Missing/)
    expect(() => new GoalBoard(members, [{ ...promise, owner: 'other' }])).toThrow(/Invalid/)
    const board = new GoalBoard(members, [promise])
    expect(board.authorize({ agentId: 'a', action: 'submit', args: { recipient: 'different' } })).toBe(false)
    const altered = new GoalBoard(members, [{ ...promise, steps: [verify] }])
    expect(() => altered.restore('a', board.checkpoint('a'))).toThrow(/mismatch/)
    const explicitNull = new GoalBoard(members, [{ ...promise, steps: [{ action: 'verify', args: { receiver: null } }] }])
    expect(explicitNull.authorize({ agentId: 'a', ...verify })).toBe(false)
    expect(() => explicitNull.restore('a', altered.checkpoint('a'))).toThrow(/mismatch/)
  })
})
