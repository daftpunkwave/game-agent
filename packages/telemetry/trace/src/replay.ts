/**
 * Responsibilities: Project one agent's evidence onto a chronological timeline and locate the first replay difference.
 * Contracts: Preserve input order at equal timestamps. Keep only recognized lifecycle names, identifiers and measurements.
 * Constraints: Never expose free text, tags, payloads, command arguments or raw diagnostics. No game or transport calls.
 */
import { isJsonObject, type JsonValue } from '@game-agent/contracts'
import type { TraceCategory, TraceRecord } from './index.ts'

/** A detached step containing only the evidence needed for an execution review. */
export interface ReplayStep {
  readonly agentId: string
  readonly at: number
  readonly category: TraceCategory
  readonly name: string
  path?: string
  priority?: number
  tickId?: number
  goalId?: string
  /** Number of goal steps confirmed complete at this transition. */
  completed?: number
  actorRef?: string
  action?: string
  intentId?: string
  state?: string
  costs?: readonly { resource: string; amount: number }[]
  durationMs?: number
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
}

const names: Record<TraceCategory, readonly string[]> = {
  tick: ['runtime.started', 'task.started', 'task.suspended', 'task.resumed', 'task.success', 'task.failure',
    'node.success', 'node.failure', 'node.running', 'goal.started', 'goal.progress', 'goal.uncertain', 'goal.completed', 'goal.failed'],
  decision: ['decision.proposed', 'decision.abstained', 'decision.failed', 'decision.limited'],
  intent: ['intent.refused', 'intent.accepted', 'intent.completed', 'intent.rejected', 'intent.in-doubt', 'intent.reconciled'],
  fault: ['events.gap'],
  ingress: [], settlement: [], operator: [],
}

function isDecisionPath(value: string): boolean {
  const segments = value.split('/')
  return segments[0] === 'root' && segments.slice(1).every(segment => segment.length > 0 && [...segment].every(char => char >= '0' && char <= '9'))
}

function readCosts(value: JsonValue | undefined) {
  if (!Array.isArray(value)) return undefined
  const costs: { resource: string; amount: number }[] = []
  for (const item of value) {
    if (!isJsonObject(item) || typeof item.resource !== 'string' || !item.resource.trim() ||
        typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount < 0) return undefined
    costs.push({ resource: item.resource, amount: item.amount })
  }
  return costs
}

function project({ at, agentId, category, name, detail }: TraceRecord): ReplayStep {
  const step: ReplayStep = { at, agentId, category, name: names[category].includes(name) ? name : category }
  if (category === 'tick') {
    if (typeof detail.path === 'string' && isDecisionPath(detail.path)) step.path = detail.path
    if (typeof detail.priority === 'number' && Number.isFinite(detail.priority)) step.priority = detail.priority
    if (typeof detail.tickId === 'number' && Number.isSafeInteger(detail.tickId)) step.tickId = detail.tickId
    if (step.name.startsWith('goal.')) {
      if (typeof detail.goalId === 'string' && detail.goalId) step.goalId = detail.goalId
      if (typeof detail.actorRef === 'string' && detail.actorRef) step.actorRef = detail.actorRef
      if (typeof detail.completed === 'number' && Number.isSafeInteger(detail.completed) && detail.completed >= 0) {
        step.completed = detail.completed
      }
    }
  } else if (category === 'intent' || category === 'settlement') {
    if (typeof detail.intentId === 'string' && detail.intentId) step.intentId = detail.intentId
    if (typeof detail.action === 'string' && detail.action) step.action = detail.action
    if (typeof detail.state === 'string' &&
        ['accepted', 'in-doubt', 'rejected', 'succeeded', 'failed', 'unknown', 'overdue'].includes(detail.state)) step.state = detail.state
    const costs = readCosts(detail.costs)
    if (costs !== undefined) step.costs = costs
  } else if (category === 'decision') {
    for (const key of ['durationMs', 'inputTokens', 'outputTokens', 'cachedInputTokens'] as const) {
      const value = detail[key]
      if (typeof value === 'number' && Number.isFinite(value) && value >= 0 &&
          (key === 'durationMs' || Number.isSafeInteger(value))) step[key] = value
    }
  }
  return step
}

/** Internal projection in emission order. A game event's timestamp may precede its local receipt. */
export function projectTrace(records: Iterable<TraceRecord>, agentId: string): ReplayStep[] {
  const steps: ReplayStep[] = []
  for (const record of records) if (record.agentId === agentId) steps.push(project(record))
  return steps
}

/** Reconstruct a single agent's observed timeline without replaying side effects. */
export function replayTrace(records: Iterable<TraceRecord>, agentId: string): ReplayStep[] {
  return projectTrace(records, agentId).sort((a, b) => a.at - b.at)
}

/** Compare projected timelines, including timestamps. Return undefined when all retained evidence agrees. */
export function firstTraceDifference(expected: Iterable<TraceRecord>, actual: Iterable<TraceRecord>, agentId: string) {
  const left = replayTrace(expected, agentId)
  const right = replayTrace(actual, agentId)
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (JSON.stringify(left[index]) !== JSON.stringify(right[index])) {
      return { index, expected: left[index] ?? null, actual: right[index] ?? null }
    }
  }
  return undefined
}
