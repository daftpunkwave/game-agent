/**
 * Responsibilities: Evaluate decisions, preemptions, command settlement, goal fulfillment and declared resource use.
 * Contracts: Count each intent once. Report missing or conflicting evidence separately from observed outcomes.
 * Constraints: Reads a projected single-agent timeline. No player content, game rules, inferred charges or model calls.
 */
import type { TraceRecord } from './index.ts'
import { projectTrace, type ReplayStep } from './replay.ts'

function latency(durations: readonly number[]) {
  let total = 0
  let maximum = 0
  for (const duration of durations) {
    total += duration
    maximum = Math.max(maximum, duration)
  }
  const samples = durations.length
  return { samples, meanMs: samples ? total / samples : null, maxMs: samples ? maximum : null }
}

function decisions(steps: readonly ReplayStep[]) {
  let count = 0
  let failed = 0
  let limited = 0
  let missingUsage = 0
  const durations: number[] = []
  const usage = { inputTokens: null, outputTokens: null, cachedInputTokens: null } as Record<
    'inputTokens' | 'outputTokens' | 'cachedInputTokens', number | null
  >
  for (const step of steps) {
    if (step.category !== 'decision' || step.name === 'decision') continue
    if (step.name === 'decision.limited') {
      limited += 1
      continue
    }
    count += 1
    if (step.name === 'decision.failed') failed += 1
    if (step.durationMs !== undefined) durations.push(step.durationMs)
    if (step.inputTokens === undefined || step.outputTokens === undefined || step.cachedInputTokens === undefined) missingUsage += 1
    for (const key of ['inputTokens', 'outputTokens', 'cachedInputTokens'] as const) {
      if (step[key] !== undefined) usage[key] = (usage[key] ?? 0) + step[key]
    }
  }
  return { count, failed, limited, latency: latency(durations), usage, missingUsage }
}

function preemptions(steps: readonly ReplayStep[]) {
  const durations: number[] = []
  let suspended = 0
  // A scheduler can suspend several siblings in the same tick. No one-to-one pairing is known in that case.
  const waiting = new Map<string, ReplayStep | null>()
  for (const step of steps) {
    // A new runtime may restart its tick sequence. Pending goals and commands can survive this boundary.
    if (step.name === 'runtime.started') waiting.clear()
    if (step.name === 'task.suspended') suspended += 1
    if (step.path === undefined || step.priority === undefined || step.tickId === undefined) continue
    const key = `${step.tickId}:${step.path.slice(0, step.path.lastIndexOf('/'))}`
    if (step.name === 'task.suspended') {
      waiting.set(key, waiting.has(key) ? null : step)
    } else if (step.name === 'task.started' || step.name === 'task.resumed') {
      const previous = waiting.get(key)
      if (!previous || previous.path === step.path || previous.priority === undefined || step.priority <= previous.priority) continue
      if (step.at >= previous.at) durations.push(step.at - previous.at)
      waiting.delete(key)
    }
  }
  return { suspended, unmatched: suspended - durations.length, latency: latency(durations) }
}

function goals(steps: readonly ReplayStep[]) {
  const open = new Map<string, 'active' | 'uncertain'>()
  let progress = 0
  let completed = 0
  let failed = 0
  let unmatched = 0
  for (const step of steps) {
    if (!step.name.startsWith('goal.')) continue
    const key = JSON.stringify([step.goalId, step.actorRef])
    if (!step.goalId) unmatched += 1
    else if (step.name === 'goal.started') {
      if (open.has(key)) unmatched += 1
      open.set(key, 'active')
    } else if (!open.has(key)) unmatched += 1
    else if (step.name === 'goal.uncertain') open.set(key, 'uncertain')
    else if (step.name === 'goal.progress') {
      progress += 1
      open.set(key, 'active')
    } else {
      open.delete(key)
      if (step.name === 'goal.completed') completed += 1
      else if (step.name === 'goal.failed') failed += 1
    }
  }
  const closed = completed + failed
  const uncertain = [...open.values()].filter(state => state === 'uncertain').length
  return { completed, failed, progress, uncertain, open: open.size - uncertain, unmatched, fulfillmentRate: closed ? completed / closed : null }
}

interface IntentEvidence {
  dispatch?: ReplayStep
  accepted: boolean
  outstanding?: 'pending' | 'in-doubt'
  outcomes: Set<string>
}

function actionsAndCosts(steps: readonly ReplayStep[]) {
  const intents = new Map<string, IntentEvidence>()
  const actions = {
    accepted: 0, refused: 0, rejected: 0, succeeded: 0, failed: 0, pending: 0, inDoubt: 0, unknown: 0,
    unmatched: 0, missingDispatch: 0, conflicting: 0,
  }
  const totals = new Map<string, number>()
  let missingCosts = 0
  for (const step of steps) {
    if (step.category !== 'intent' && step.category !== 'settlement') continue
    if (step.name === 'intent.refused') {
      actions.refused += 1
      continue
    }
    if (!step.intentId || step.name === 'intent') {
      actions.unmatched += 1
      continue
    }
    const evidence: IntentEvidence = intents.get(step.intentId) ?? { accepted: false, outcomes: new Set() }
    intents.set(step.intentId, evidence)
    if (step.category === 'intent' && step.name !== 'intent.reconciled') evidence.dispatch ??= step
    if (step.name === 'intent.accepted') evidence.accepted = true
    if (step.name === 'intent.in-doubt' || step.state === 'in-doubt') evidence.outstanding = 'in-doubt'
    else if (step.name === 'intent.accepted' || step.state === 'accepted' || step.state === 'overdue') evidence.outstanding = 'pending'
    if (step.name === 'intent.completed') evidence.outcomes.add('succeeded')
    if (step.name === 'intent.rejected') evidence.outcomes.add('rejected')
    if (step.state === 'succeeded' || step.state === 'failed' || step.state === 'rejected' || step.state === 'unknown') {
      evidence.outcomes.add(step.state)
    } else if (step.category === 'settlement' || (step.name === 'intent.reconciled' && !step.state)) actions.unmatched += 1
  }
  // An event's server timestamp can precede the local receipt. Resolve only after collecting all evidence.
  for (const { accepted, dispatch, outcomes, outstanding } of intents.values()) {
    if (accepted) actions.accepted += 1
    if (dispatch === undefined) actions.missingDispatch += 1
    if (dispatch?.costs === undefined) missingCosts += 1
    else for (const { resource, amount } of dispatch.costs) totals.set(resource, (totals.get(resource) ?? 0) + amount)
    if (outcomes.size > 1) actions.conflicting += 1
    else if (outcomes.has('succeeded')) actions.succeeded += 1
    else if (outcomes.has('failed')) actions.failed += 1
    else if (outcomes.has('rejected')) actions.rejected += 1
    else if (outcomes.has('unknown')) actions.unknown += 1
    else if (outstanding === 'in-doubt') actions.inDoubt += 1
    else if (outstanding === 'pending') actions.pending += 1
    else actions.unknown += 1
  }
  return { actions, resources: { declared: Object.fromEntries(totals), missingCosts } }
}

/** Summarize only reported evidence in this window. Empty denominators and unreported token totals return null. */
export function evaluateTrace(records: Iterable<TraceRecord>, agentId: string) {
  // Match transitions in writer order, before display-time sorting mixes server and runtime clocks.
  const steps = projectTrace(records, agentId)
  return {
    agentId, decisions: decisions(steps), preemptions: preemptions(steps), goals: goals(steps),
    ...actionsAndCosts(steps),
  }
}

/** Metrics for a single agent over the supplied window. */
export type TraceEvaluation = ReturnType<typeof evaluateTrace>
