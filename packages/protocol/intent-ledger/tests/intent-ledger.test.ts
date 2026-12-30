/**
 * Responsibilities: Verify intent settlement, overdue detection, reconciliation, and illegal transitions.
 * Contracts: Uses a ManualClock so every deadline is deterministic.
 * Constraints: Exercises only the public ledger API.
 */
import { describe, expect, it } from 'vitest'
import type { GameIntent, RawGameEvent } from '@game-agent/contracts'
import { ManualClock } from '@game-agent/ports'
import { IntentLedger } from '../src/index.ts'

function intent(intentId: string): GameIntent {
  return { intentId, agentId: 'a1', action: 'march', args: {}, source: 'tree', issuedAt: 0, idempotencyKey: `a1:${intentId}` }
}

function settleEvent(correlationId: string, settlement: 'succeeded' | 'failed'): RawGameEvent {
  return { eventId: `e-${correlationId}`, agentId: 'a1', type: 'march.finished', occurredAt: 0, correlationId, settlement, fields: { loot: 5 } }
}

function createLedger(clock: ManualClock): IntentLedger {
  return new IntentLedger({ clock, graceMs: 1_000, graceRatio: 0.1, defaultSettleMs: 60_000 })
}

describe('IntentLedger', () => {
  it('restores only uncertain or accepted commands as open and never resumes a recorded send', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('recorded'))
    ledger.record(intent('preparing'), 'exclusive')
    ledger.prepareSend('preparing')
    for (const id of ['sent', 'in-doubt', 'accepted', 'overdue']) {
      ledger.record(intent(id))
      ledger.markSent(id)
    }
    ledger.markInDoubt('in-doubt', 'interrupted')
    ledger.applyReceipt('accepted', { kind: 'accepted', correlationId: 'c1' })
    ledger.applyReceipt('overdue', { kind: 'accepted', correlationId: 'c2' })
    ledger.markOverdue('overdue')
    const snapshot = JSON.parse(JSON.stringify(ledger.checkpoint()))
    expect(JSON.stringify(snapshot)).not.toContain('interrupted')
    expect(ledger.get('preparing')?.state).toBe('recorded')
    const resumed = createLedger(clock)
    expect(() => resumed.restore(snapshot, 'another')).toThrow(/identity/)
    expect(() => resumed.restore({ ...snapshot, entries: [snapshot.entries[0], snapshot.entries[0]] })).toThrow(/Duplicate/)
    resumed.restore(snapshot, 'a1')
    expect(resumed.get('recorded')?.state).toBe('rejected')
    expect(resumed.get('preparing')).toMatchObject({ state: 'in-doubt', exclusiveGroup: 'exclusive' })
    expect(resumed.open().map(entry => entry.state)).toEqual(['in-doubt', 'in-doubt', 'in-doubt', 'accepted', 'overdue'])
    expect([...resumed.replayGuards()]).toEqual(resumed.open())
    expect(resumed.settleFromEvent({ ...settleEvent('c1', 'succeeded'), agentId: 'another' }).kind).toBe('external')
    expect(resumed.settleFromEvent(settleEvent('c2', 'succeeded')).kind).toBe('settled')
    clock.advance(60_001)
    expect(resumed.collectOverdue().map(entry => entry.intent.intentId)).toEqual(['accepted'])
    expect([...resumed.replayGuards()]).toHaveLength(4)
    expect(resumed.checkpoint().recordedCount).toBe(6)
  })

  it('evicts terminal entries in completion order without losing open intents or their correlations', () => {
    const clock = new ManualClock(0)
    const ledger = new IntentLedger({ clock, graceMs: 0, graceRatio: 0, defaultSettleMs: 10, terminalCapacity: 1 })
    for (const id of ['pending', 'last', 'first']) {
      ledger.record(intent(id))
      ledger.markSent(id)
      ledger.applyReceipt(id, { kind: 'accepted', correlationId: id })
    }
    ledger.settleFromEvent(settleEvent('first', 'succeeded'))
    ledger.settleFromEvent(settleEvent('last', 'failed'))
    expect(ledger.get('first')).toBeUndefined()
    expect(ledger.settleFromEvent(settleEvent('first', 'succeeded')).kind).toBe('external')
    expect(ledger.settleFromEvent(settleEvent('last', 'failed')).kind).toBe('duplicate')
    expect(ledger.checkpoint()).toMatchObject({ recordedCount: 3, entries: [{ state: 'failed' }, { state: 'accepted' }] })
    expect(ledger.settleFromEvent(settleEvent('pending', 'succeeded')).kind).toBe('settled')
    expect(ledger.open()).toEqual([])
  })

  it('settles an accepted intent only through its correlation id', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('i1'))
    ledger.markSent('i1')
    ledger.applyReceipt('i1', { kind: 'accepted', correlationId: 'm-7', expectedSettleAt: 10_000 })

    expect(ledger.settleFromEvent(settleEvent('m-other', 'succeeded'))).toEqual({ kind: 'external' })
    const match = ledger.settleFromEvent(settleEvent('m-7', 'succeeded'))
    expect(match.kind).toBe('settled')
    expect(ledger.get('i1')?.state).toBe('succeeded')
    expect(ledger.get('i1')?.outcome).toEqual({ loot: 5 })
    expect(ledger.settleFromEvent(settleEvent('m-7', 'succeeded')).kind).toBe('duplicate')
  })

  it('compacts repeated pending checks across restarts while preserving the deadline and a late result', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('i1'))
    ledger.markSent('i1')
    ledger.applyReceipt('i1', { kind: 'accepted', correlationId: 'c' })
    for (let index = 0; index < 1_000; index++) {
      clock.advance(60_001)
      ledger.collectOverdue()
      ledger.resolveReconciliation('i1', { kind: 'pending' })
    }
    const restored = createLedger(clock)
    restored.restore(JSON.parse(JSON.stringify(ledger.checkpoint())))
    const entry = restored.get('i1')
    expect(entry).toMatchObject({ pendingChecks: 1_000, deadline: clock.now() + 60_000, acceptedAt: 0 })
    expect(entry?.history.map(item => item.state)).toEqual(['recorded', 'sent', 'accepted', 'overdue', 'accepted'])
    expect(entry?.history.at(-1)?.at).toBe(clock.now())
    restored.markOverdue('i1')
    restored.resolveReconciliation('i1', { kind: 'pending' })
    expect(restored.settleFromEvent(settleEvent('c', 'succeeded')).kind).toBe('settled')
    expect(restored.get('i1')?.pendingChecks).toBe(1_001)
    expect(restored.get('i1')?.history).toHaveLength(6)
    expect([...restored.replayGuards()]).toEqual([])
  })

  it('accepts and compacts a legacy pending history that ends overdue', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('i1'))
    ledger.markSent('i1')
    ledger.applyReceipt('i1', { kind: 'accepted', correlationId: 'c' })
    const old = ledger.checkpoint()
    const history = old.entries[0]!.history
    for (let at = 1; at <= 5; at += 2) history.push({ state: 'overdue', at }, { state: 'accepted', at: at + 1 })
    history.push({ state: 'overdue', at: 7 })
    old.entries[0]!.state = 'overdue'
    const restored = createLedger(clock)
    restored.restore(old)
    expect(restored.get('i1')?.pendingChecks).toBe(3)
    expect(restored.get('i1')?.history.map(item => item.at)).toEqual([0, 0, 0, 5, 6, 7])
    expect(restored.resolveReconciliation('i1', { kind: 'failed', reason: 'cancelled' }).state).toBe('failed')
  })

  it('keeps the first correlation binding when a subsequent receipt collides, independently per agent', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    for (const id of ['first', 'second', 'other']) {
      ledger.record({ ...intent(id), agentId: id === 'other' ? 'a2' : 'a1' })
      ledger.markSent(id)
      ledger.applyReceipt(id, { kind: 'accepted', correlationId: 'c' })
    }
    const restored = createLedger(clock)
    restored.restore(ledger.checkpoint())
    expect(restored.settleFromEvent(settleEvent('c', 'succeeded'))).toMatchObject({
      kind: 'settled', entry: { intent: { intentId: 'first' } },
    })
    expect(restored.get('other')?.state).toBe('accepted')
    expect(restored.get('second')?.state).toBe('in-doubt')
    expect(restored.get('second')?.correlationId).toBeUndefined()
    expect(restored.settleFromEvent(settleEvent('c', 'failed')).kind).toBe('duplicate')
    expect(restored.resolveReconciliation('second', { kind: 'succeeded', outcome: null }).state).toBe('succeeded')
  })

  it('marks overdue after the expected time plus grace and reconciles by query', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('i1'))
    ledger.markSent('i1')
    ledger.applyReceipt('i1', { kind: 'accepted', correlationId: 'm-1', expectedSettleAt: 20_000 })

    clock.advance(22_000)
    expect(ledger.collectOverdue()).toHaveLength(0)
    clock.advance(1)
    const overdue = ledger.collectOverdue()
    expect(overdue.map((entry) => entry.intent.intentId)).toEqual(['i1'])
    expect(ledger.get('i1')?.state).toBe('overdue')

    ledger.resolveReconciliation('i1', { kind: 'pending', expectedSettleAt: 30_000 })
    expect(ledger.get('i1')?.state).toBe('accepted')
    ledger.resolveReconciliation('i1', { kind: 'failed', reason: 'target moved' })
    expect(ledger.get('i1')?.state).toBe('failed')
    expect(ledger.open()).toHaveLength(0)
  })

  it('keeps an in-doubt send distinct from a failure and rejects illegal transitions', () => {
    const clock = new ManualClock(0)
    const ledger = createLedger(clock)
    ledger.record(intent('i1'))
    ledger.markSent('i1')
    ledger.markInDoubt('i1', 'socket closed')
    expect(ledger.get('i1')?.state).toBe('in-doubt')
    expect(() => ledger.applyReceipt('i1', { kind: 'accepted', correlationId: 'x' })).toThrowError(/cannot move from in-doubt/)
    ledger.resolveReconciliation('i1', { kind: 'unknown' })
    expect(ledger.get('i1')?.state).toBe('unknown')
  })

  it('refuses to record the same intent twice', () => {
    const ledger = createLedger(new ManualClock(0))
    ledger.record(intent('i1'))
    expect(() => ledger.record(intent('i1'))).toThrowError(/already recorded/)
  })
})
