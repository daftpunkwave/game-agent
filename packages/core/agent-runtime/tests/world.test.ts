/**
 * Responsibilities: Verify public facts, reports, relationships and decision budgets against an injected clock.
 * Contracts: Stale or attributed evidence never reappears as current state. Decisions consume admission even when they fail.
 * Constraints: Deterministic game-neutral examples only.
 */
import { describe, expect, it } from 'vitest'
import { ManualClock } from '@game-agent/ports'
import type { AgentEvent, JsonValue } from '@game-agent/contracts'
import { DecisionBudget, SocialMemory, WorldState } from '../src/index.ts'

function world() {
  const clock = new ManualClock(10)
  const mirror = new Map<string, JsonValue>([['local', true]])
  const options = {
    historyLimit: 2,
    fields: [
      { view: 'target', field: 'range', ttlMs: 10, rememberMs: 30, invalidateOn: ['lost'] },
      { view: 'target', field: 'data', rememberMs: 10 },
    ],
  }
  const facts = new WorldState('observer', clock, mirror, options)
  const snapshot = { agentId: 'observer', takenAt: 10, views: { target: { range: 7, data: { signal: 2 }, ephemeral: 4 } } }
  facts.apply(snapshot)
  return { facts, options, snapshot, mirror, clock }
}

function event(id: string, at: number, name: string, ref?: string): AgentEvent {
  return { agentId: 'observer', eventId: id, type: 'lost', occurredAt: at, fields: {},
    untrusted: [{ kind: 'untrusted-text', channel: 'public', text: 'untrusted', flags: [], speaker: name,
      ...(ref === undefined ? {} : { speakerRef: ref }) }] }
}

describe('public world state', () => {
  it('replaces fields atomically, keeps omitted patch fields and retires omitted full fields', () => {
    const { facts, snapshot, mirror } = world()
    const patch = { ...snapshot, takenAt: 12, views: { target: { data: { changed: 1 } } } }
    facts.apply(patch, { mode: 'patch' })
    expect(facts.observation().views).toEqual({ target: { range: 7, data: { changed: 1 }, ephemeral: 4 } })
    expect(facts.inspect('target', 'range')).toMatchObject({ state: 'known', fact: { observedAt: 10, source: 'snapshot' } })
    expect(facts.inspect('target', 'data')).toMatchObject({ state: 'known', fact: { observedAt: 12, source: 'patch' } })
    expect(facts.apply(snapshot)).toBe(false)
    facts.apply(patch)
    expect([...mirror.keys()]).toEqual(['local', 'target.data'])
    expect(facts.inspect('target', 'range')).toMatchObject({ state: 'unknown', previous: { value: 7, reason: 'missing' } })
    expect(facts.inspect('target', 'ephemeral')).toEqual({ state: 'unknown' })
    expect(() => facts.apply({ ...snapshot, agentId: 'other' })).toThrow(/identity/)
    expect(() => facts.apply({ ...snapshot, takenAt: NaN })).toThrow(/timestamp/)
  })

  it('retains explicit null but distinguishes removal, expiry and later forgetting', () => {
    const { facts, clock, mirror, snapshot } = world()
    facts.apply({ ...snapshot, views: { target: { data: null } } }, { mode: 'patch' })
    expect(mirror.get('target.data')).toBeNull()
    facts.apply(snapshot, { mode: 'patch', removed: [{ view: 'target', field: 'data' }] })
    expect(facts.inspect('target', 'data')).toMatchObject({ state: 'unknown', previous: { reason: 'removed' } })
    expect(facts.expire()).toBe(20)
    clock.advance(10)
    expect(facts.observation().views).toEqual({ target: { ephemeral: 4 } })
    expect(mirror.has('target.range')).toBe(false)
    expect(facts.history()).toMatchObject([{ reason: 'expired', observedAt: 10, lostAt: 20, forgetAt: 50 }])
    clock.advance(30)
    expect(facts.history()).toEqual([])
  })

  it('ignores old events, withdraws visibility on loss and prevents a late snapshot from reviving a target', () => {
    const { facts, snapshot } = world()
    facts.invalidate(event('old', 9, 'name'))
    expect(facts.inspect('target', 'range').state).toBe('known')
    facts.invalidate(event('current', 13, 'name'))
    facts.apply({ ...snapshot, takenAt: 12 })
    expect(facts.inspect('target', 'range')).toMatchObject({ state: 'unknown', previous: { reason: 'event', eventId: 'current' } })
    facts.apply({ ...snapshot, takenAt: 13 })
    expect(facts.inspect('target', 'range').state).toBe('unknown')
    facts.apply({ ...snapshot, takenAt: 14 })
    expect(facts.inspect('target', 'range').state).toBe('known')
    expect(facts.history()).toEqual([])
  })

  it('isolates mutable blackboard references and restores only past evidence', () => {
    const { facts, snapshot, mirror, clock, options } = world()
    snapshot.views.target.data.signal = 5
    ;(mirror.get('target.data') as { signal: number }).signal = 8
    expect(facts.observation().views['target']?.['data']).toEqual({ signal: 2 })
    const restored = new WorldState('observer', clock, new Map(), options)
    restored.restore(JSON.parse(JSON.stringify(facts.checkpoint())))
    expect(restored.observation().views).toEqual({})
    expect(restored.history().map(f => f.reason)).toEqual(['restart', 'restart'])
    expect(restored.inspect('target', 'ephemeral')).toEqual({ state: 'unknown' })
  })

  it('does not extend retention by the time an agent slept', () => {
    const { clock, facts } = world()
    clock.advance(10000)
    expect(facts.inspect('target', 'range')).toEqual({ state: 'unknown' })
    expect(facts.checkpoint().some(entry => entry.field === 'range')).toBe(false)
  })

  it('persists invalidation watermarks so an old snapshot cannot revive after restart', () => {
    const { facts, snapshot, clock, options } = world()
    facts.invalidate(event('lost-now', 13, 'lost'))
    const watermarks = facts.checkpointWatermarks()
    const restored = new WorldState('observer', clock, new Map(), options)
    restored.restore([], watermarks)
    expect(restored.apply({ ...snapshot, takenAt: 13 })).toBe(true)
    expect(restored.inspect('target', 'range').state).toBe('unknown')
    expect(restored.apply({ ...snapshot, takenAt: 14 })).toBe(true)
    expect(restored.inspect('target', 'range').state).toBe('known')
  })

  it('rejects malformed persisted facts and non-finite watermarks', () => {
    const { facts, options, clock } = world()
    const restored = new WorldState('observer', clock, new Map(), options)
    expect(() => restored.restore([{ view: 'target', field: 'range', value: undefined, observedAt: 1, source: 'snapshot', lostAt: 1, reason: 'restart', forgetAt: 2 } as never])).toThrow(/world history/)
    expect(() => restored.restore([], { latest: Infinity, invalidatedAt: [] })).toThrow(/world watermarks/)
    expect(() => restored.restore([], { latest: 1, invalidatedAt: [{ view: '', field: 'range', at: 1 }] })).toThrow(/world watermarks/)
    expect(facts.history()).toHaveLength(0)
  })
})

describe('social evidence', () => {
  it('uses stable references across renames, preserves the source of trust and never conflates names', () => {
    const clock = new ManualClock(10)
    const social = new SocialMemory(clock)
    social.observe(event('1', 1, 'Alex', 'actor-1'))
    social.setTrust('actor-1', 0.7, 'confirmed transfer')
    social.observe(event('2', 3, 'Robin', 'actor-1'))
    social.observe(event('3', 2, 'stale name', 'actor-1'))
    social.observe(event('4', 4, 'Robin', 'actor-2'))
    social.observe(event('5', 5, 'Robin'))
    const copy = new SocialMemory(clock)
    copy.restore(social.checkpoint())
    expect(copy.relationship('actor-1')).toEqual({
      actorRef: 'actor-1', name: 'Robin', lastSeenAt: 3, sourceEventId: '2',
      trust: { value: 0.7, at: 10, source: 'confirmed transfer' },
    })
    expect(copy.relationship('actor-2')?.trust).toBeUndefined()
    expect(copy.relationship('Robin')).toBeUndefined()
    expect(JSON.stringify(copy.context())).not.toContain('untrusted')
    expect(() => social.setTrust('Robin', 1, 'message')).toThrow(/Invalid/)
  })

  it('separates reports from inferences and applies expiry and bounded retention', () => {
    const clock = new ManualClock(10)
    const social = new SocialMemory(clock, 2)
    const claim = { kind: 'report', source: 'actor-9', subject: 'signal', at: 10, expiresAt: 15, text: 'weak' } as const
    social.remember(claim)
    social.remember({ ...claim, kind: 'inference', expiresAt: 25 })
    social.remember({ ...claim, at: 9, text: 'old' })
    expect(social.checkpoint().reports.map(r => r.text)).toEqual(['weak', 'weak'])
    clock.advance(5)
    expect(social.checkpoint().reports.map(r => r.kind)).toEqual(['inference'])
    clock.advance(10)
    expect(social.context()).toEqual({})
    for (let n = 0; n < 5; n++) social.observe(event(String(n), n, 'name', 'ref-' + n))
    expect(social.checkpoint().actors.map(actor => actor.actorRef)).toEqual(['ref-3', 'ref-4'])
  })

  it('expires reports before applying the bounded social capacity', () => {
    const clock = new ManualClock(10)
    const social = new SocialMemory(clock, 2)
    social.remember({ kind: 'report', source: 'a', subject: 'old', text: 'old', at: 10, expiresAt: 11 })
    social.remember({ kind: 'report', source: 'b', subject: 'live', text: 'live', at: 10, expiresAt: 100 })
    clock.advance(2)
    social.remember({ kind: 'report', source: 'c', subject: 'new', text: 'new', at: 12, expiresAt: 100 })
    expect(social.checkpoint().reports.map(item => item.subject)).toEqual(['live', 'new'])
  })
})

describe('decision admission', () => {
  it('charges a missing or malformed report to the admission window and never treats it as free', () => {
    const config = { dailyTokens: 200 }
    const budget = new DecisionBudget(config)
    const first = DecisionBudget.acquire([budget], 'root', 10)
    if (!('release' in first)) throw new Error('Expected admission')
    expect(DecisionBudget.acquire([budget], 'root', 11)).toEqual({ blocked: 'concurrency' })
    const afterCrash = new DecisionBudget(config)
    afterCrash.restore(budget.checkpoint())
    expect(DecisionBudget.acquire([afterCrash], 'root', 12)).toEqual({ blocked: 'usage-unavailable', wakeAt: 86_400_000 })
    first.release({ inputTokens: 10, outputTokens: -1, cachedInputTokens: 0 })
    expect(budget.checkpoint()).toMatchObject({ tokens: 0, calls: 1, unreportedCalls: 1 })
    expect(DecisionBudget.acquire([budget], 'root', 13)).toEqual({ blocked: 'usage-unavailable', wakeAt: 86_400_000 })
    const tomorrow = DecisionBudget.acquire([budget], 'root', 86_400_001)
    if (!('release' in tomorrow)) throw new Error('Expected a new window')
    tomorrow.release()
    expect(DecisionBudget.acquire([budget], 'root', 20)).toEqual({ blocked: 'usage-unavailable', wakeAt: 172_800_000 })
    expect(() => new DecisionBudget(config).restore({ ...budget.checkpoint(), unreportedCalls: 9 })).toThrow(/usage/)
  })

  it('does not let a late cost or release from yesterday change the current outstanding count', () => {
    const budget = new DecisionBudget({ maxConcurrent: 2, dailyTokens: 100 })
    const first = DecisionBudget.acquire([budget], 'root', 0)
    const second = DecisionBudget.acquire([budget], 'root', 86_400_000)
    if (!('release' in first) || !('release' in second)) throw new Error('Expected two reservations')
    first.release({ inputTokens: 200, outputTokens: 2, cachedInputTokens: 0 })
    expect(budget.checkpoint()).toMatchObject({ calls: 1, tokens: 0, unreportedCalls: 1 })
    second.release({ inputTokens: 15, outputTokens: 5, cachedInputTokens: 0 })
    expect(budget.checkpoint()).toEqual({ day: 1, calls: 1, tokens: 20, cost: 0, lastAt: 86_400_000 })
  })

  it('atomically shares concurrency across agents while enforcing task-specific retry intervals', () => {
    const realm = new DecisionBudget({ maxConcurrent: 1 })
    const task = new DecisionBudget({ path: 'root/1', minIntervalMs: 200 })
    const first = DecisionBudget.acquire([task, realm], 'root/1/0', 0)
    expect(DecisionBudget.acquire([realm], 'root/2', 1)).toEqual({ blocked: 'concurrency' })
    if (!('release' in first)) throw new Error('Expected admission')
    first.release()
    first.release()
    expect(DecisionBudget.acquire([realm, task], 'root/1/0', 100)).toEqual({ blocked: 'interval', wakeAt: 200 })
    expect(realm.checkpoint().calls).toBe(1)
    expect(DecisionBudget.acquire([realm, task], 'root/10', 100)).toHaveProperty('release')
    expect(task.checkpoint().calls).toBe(1)
  })

  it('tracks actual usage against the admission day and survives a restart', () => {
    const config = { pricing: { inputPerMillion: 2, outputPerMillion: 4, dailyCost: 0.0001 } }
    const budget = new DecisionBudget(config)
    const first = DecisionBudget.acquire([budget], 'root', 0)
    if (!('release' in first)) throw new Error('Expected admission')
    first.release({ inputTokens: 30, outputTokens: 10, cachedInputTokens: 20 })
    expect(budget.checkpoint()).toMatchObject({ calls: 1, tokens: 40, cost: 0.0001 })
    const restored = new DecisionBudget(config)
    restored.restore(budget.checkpoint())
    expect(DecisionBudget.acquire([restored], 'root', 10)).toEqual({ blocked: 'daily', wakeAt: 86_400_000 })
    expect(DecisionBudget.acquire([restored], 'root', 86_400_000)).toHaveProperty('release')
  })
})
