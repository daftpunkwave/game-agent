/**
 * Responsibilities: Verify replay privacy, intent evidence, task response, goal outcomes and measured usage.
 * Contracts: Timelines are stable and local to one agent. Missing or contradictory observations remain explicit.
 * Constraints: Deterministic trace records only. No storage, transport or model calls.
 */
import { describe, expect, it } from 'vitest'
import { evaluateTrace, firstTraceDifference, replayTrace, type TraceRecord } from '../src/index.ts'

function step(at: number, name: string, detail: TraceRecord['detail'] = {}): TraceRecord {
  const category = name.startsWith('intent.') ? 'intent' : name.startsWith('decision.') ? 'decision'
    : name === 'arrival' ? 'settlement' : 'tick'
  return { at, agentId: 'a', category, name, tags: [], detail }
}

describe('single-agent trace replay', () => {
  it('compares stable projected timelines while dropping text, diagnostics, arbitrary names and unrelated agents', () => {
    const records = [
      step(2, 'decision.abstained', { rationale: 'private', durationMs: 7 }),
      step(1, 'goal.started', { goalId: 'g', text: 'private' }),
      { ...step(1, 'private', { playerText: ['private'] }), tags: ['private'] },
      { ...step(0, 'goal.failed', { goalId: 'g' }), agentId: 'other' },
    ]
    const timeline = replayTrace(records, 'a')
    expect(timeline.map(item => item.name)).toEqual(['goal.started', 'tick', 'decision.abstained'])
    expect(JSON.stringify(timeline)).not.toContain('private')
    expect(firstTraceDifference(records, [...records.slice(1), step(2, 'decision.abstained', { durationMs: 7 })], 'a')).toBeUndefined()
    expect(firstTraceDifference(records, records.slice(1), 'a')).toMatchObject({
      index: 2, expected: { name: 'decision.abstained', durationMs: 7 }, actual: null,
    })
    expect(records[0]?.at).toBe(2)
  })

  it('counts attempts independently from blocked calls and preserves unknown usage and latency', () => {
    const { decisions } = evaluateTrace([
      step(1, 'decision.proposed', { durationMs: 4, inputTokens: 7, outputTokens: 2, cachedInputTokens: 0 }),
      step(2, 'decision.abstained', { durationMs: 0, inputTokens: 3, outputTokens: 0, cachedInputTokens: 1 }),
      step(3, 'decision.failed', { durationMs: -1, inputTokens: -2 }),
      step(4, 'decision.limited', { durationMs: 500 }),
    ], 'a')
    expect(decisions).toEqual({
      count: 3, failed: 1, limited: 1, latency: { samples: 2, meanMs: 2, maxMs: 4 },
      usage: { inputTokens: 10, outputTokens: 2, cachedInputTokens: 1 }, missingUsage: 1,
    })
    expect(evaluateTrace([], 'a')).toMatchObject({
      decisions: { latency: { samples: 0, meanMs: null, maxMs: null }, usage: { inputTokens: null } },
      goals: { fulfillmentRate: null },
    })
  })

  it('matches only higher-priority siblings in the same tick and leaves ambiguous suspensions unresolved', () => {
    const { preemptions } = evaluateTrace([
      step(10, 'task.suspended', { path: 'root/0/1', priority: 3, tickId: 4 }),
      step(11, 'task.started', { path: 'root/1/2', priority: 9, tickId: 4 }),
      step(12, 'task.started', { path: 'root/0/2', priority: 9, tickId: 5 }),
      step(13, 'task.started', { path: 'root/0/2', priority: 3, tickId: 4 }),
      step(14, 'task.resumed', { path: 'root/0/3', priority: 5, tickId: 4 }),
      step(15, 'task.suspended', { path: 'root/0', priority: 1, tickId: 6 }),
      step(16, 'task.suspended', { path: 'root/1', priority: 1, tickId: 6 }),
      step(17, 'task.started', { path: 'root/2', priority: 9, tickId: 6 }),
      step(18, 'task.suspended', { path: 'root/1', priority: 1 }),
    ], 'a')
    expect(preemptions).toEqual({ suspended: 4, unmatched: 3, latency: { samples: 1, meanMs: 4, maxMs: 4 } })
  })

  it('computes fulfillment only from paired goals for the same actor', () => {
    const { goals } = evaluateTrace([
      step(0, 'goal.started', { goalId: 'g', actorRef: 'first' }),
      step(1, 'goal.completed', { goalId: 'g', actorRef: 'other' }),
      step(2, 'goal.failed', { goalId: 'g', actorRef: 'first' }),
      step(3, 'goal.started', { goalId: 'g' }),
      step(4, 'goal.completed', { goalId: 'g' }),
      step(5, 'goal.started', { goalId: 'g' }),
    ], 'a')
    expect(goals).toEqual({ completed: 1, failed: 1, progress: 0, uncertain: 0, open: 1, unmatched: 1, fulfillmentRate: 0.5 })
  })

  it('never matches a preemption across runtime restarts even if tick ids are reused', () => {
    const task = { path: 'root/0', priority: 1, tickId: 1 }
    const urgent = { path: 'root/1', priority: 2, tickId: 1 }
    const { preemptions } = evaluateTrace([
      step(0, 'task.suspended', task),
      step(10, 'runtime.started'),
      step(11, 'task.started', urgent),
      step(12, 'task.suspended', { ...task, tickId: 2 }),
      step(15, 'task.resumed', { ...urgent, tickId: 2 }),
      step(20, 'task.suspended', { ...task, tickId: 3 }),
      step(19, 'task.started', { ...urgent, tickId: 3 }),
    ], 'a')
    expect(preemptions).toEqual({ suspended: 3, unmatched: 2, latency: { samples: 1, meanMs: 3, maxMs: 3 } })
  })

  it('distinguishes an uncertain query from failure and clears uncertainty on a late settlement across clocks', () => {
    const goal = { goalId: 'g', actorRef: 'actor', completed: 0, title: 'private' }
    const records = [
      step(10, 'goal.started', goal),
      step(10, 'intent.accepted', { intentId: 'first', state: 'accepted', costs: [] }),
      step(20, 'goal.uncertain', goal),
      step(20, 'intent.reconciled', { intentId: 'first', state: 'in-doubt' }),
    ]
    expect(evaluateTrace(records, 'a')).toMatchObject({
      actions: { accepted: 1, pending: 0, inDoubt: 1, unknown: 0, failed: 0 },
      goals: { completed: 0, failed: 0, open: 0, uncertain: 1, progress: 0, unmatched: 0, fulfillmentRate: null },
    })
    records.push(
      step(21, 'runtime.started'),
      step(8, 'arrival', { intentId: 'first', state: 'succeeded' }),
      step(8, 'goal.progress', { ...goal, completed: 1 }),
    )
    const timeline = replayTrace(records, 'a')
    expect(timeline[1]).toEqual({ at: 8, agentId: 'a', category: 'tick', name: 'goal.progress', goalId: 'g', actorRef: 'actor', completed: 1 })
    expect(JSON.stringify(timeline)).not.toContain('private')
    expect(evaluateTrace(records, 'a')).toMatchObject({
      actions: { accepted: 1, pending: 0, inDoubt: 0, succeeded: 1 },
      goals: { open: 1, uncertain: 0, progress: 1, fulfillmentRate: null },
    })
    records.push(step(9, 'goal.completed', { ...goal, completed: 2 }))
    expect(evaluateTrace(records, 'a').goals).toEqual({
      completed: 1, failed: 0, open: 0, uncertain: 0, progress: 1, unmatched: 0, fulfillmentRate: 1,
    })
  })

  it('flags orphan goal transitions and keeps confirmed failures separate from unresolved commitments', () => {
    const records = [
      step(1, 'goal.started', { goalId: 'missed' }),
      step(2, 'goal.failed', { goalId: 'missed' }),
      step(3, 'goal.started', { goalId: 'waiting' }),
      step(4, 'goal.uncertain', { goalId: 'waiting' }),
      step(5, 'goal.progress', { goalId: 'outside', completed: 'private' }),
      step(6, 'intent.reconciled', { intentId: 'outside', state: 'in-doubt' }),
    ]
    expect(evaluateTrace(records, 'a')).toMatchObject({
      goals: { failed: 1, uncertain: 1, open: 0, progress: 0, unmatched: 1, fulfillmentRate: 0 },
      actions: { accepted: 0, pending: 0, inDoubt: 1, missingDispatch: 1 },
    })
    expect(JSON.stringify(replayTrace(records, 'a'))).not.toContain('private')
  })

  it('joins receipts, event settlements and queries once per intent across clocks and separates unresolved evidence', () => {
    const costs = [{ resource: 'credit', amount: 3 }, { resource: 'time', amount: 2 }]
    const report = evaluateTrace([
      step(10, 'intent.accepted', { intentId: '1', costs }),
      step(8, 'arrival', { intentId: '1', state: 'succeeded' }),
      step(11, 'arrival', { intentId: '1', state: 'succeeded' }),
      step(12, 'intent.accepted', { intentId: '2', costs: [] }),
      step(13, 'intent.reconciled', { intentId: '2', state: 'failed' }),
      step(14, 'intent.completed', { intentId: '3', costs }),
      step(15, 'intent.accepted', { intentId: '4' }),
      step(16, 'intent.in-doubt', { intentId: '5' }),
      step(17, 'intent.refused'),
      step(18, 'intent.rejected', { intentId: '6', costs: [] }),
      step(19, 'arrival'),
      step(20, 'intent.reconciled', { intentId: '7', state: 'unknown' }),
      step(21, 'arrival', { intentId: '8', state: 'succeeded' }),
      step(22, 'arrival', { intentId: '8', state: 'failed' }),
    ], 'a')
    expect(report.actions).toEqual({
      accepted: 3, refused: 1, rejected: 1, succeeded: 2, failed: 1, pending: 1, inDoubt: 1, unknown: 1,
      unmatched: 1, missingDispatch: 2, conflicting: 1,
    })
    expect(report.resources).toEqual({ declared: { credit: 6, time: 4 }, missingCosts: 4 })
  })
})
