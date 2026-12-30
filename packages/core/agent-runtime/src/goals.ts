/**
 * Responsibilities: Coordinate assigned multi-step goals and commitments using confirmed game evidence.
 * Contracts: A board is shared only among its declared members. Projections contain the viewer's own assignments.
 * Constraints: Game-authored steps constrain exact arguments. The board never dispatches, infers success or retries a payment.
 */
import { isJsonObject, type ActionFeedback, type JsonObject } from '@game-agent/contracts'
import type { IntentLedger } from '@game-agent/intent-ledger'
import { deepEqual } from '@game-agent/kit'

export interface GoalDefinition {
  readonly id: string
  readonly owner: string
  readonly title: string
  readonly horizon: 'short' | 'medium' | 'long'
  readonly dependsOn?: readonly string[]
  /** A public, stable counterparty reference. Never bind a promise by display name. */
  readonly actorRef?: string
  readonly steps: readonly { readonly action: string; readonly args: JsonObject }[]
}

type GoalProgress = {
  completed: number
  pending?: string
  outcome?: 'failed' | 'uncertain'
  lastIntent?: string
}
type Goal = { definition: GoalDefinition; progress: GoalProgress }
export type GoalCheckpoint = { definition: GoalDefinition; progress: GoalProgress }[]
export type GoalTransition = { goalId: string; actorRef?: string; status: 'started' | 'progress' | 'completed' | 'failed' | 'uncertain'; completed: number }
type Member = { readonly agentId: string; readonly role: string }
type Step = GoalDefinition['steps'][number]
type Move = Step & { readonly agentId: string }

function validName(value: string): boolean {
  return typeof value === 'string' && !!value.trim() && value.length <= 128
}

function matches(step: Step | undefined, command: Step): boolean {
  return step !== undefined && step.action === command.action && deepEqual(step.args, command.args, true)
}

/** A write-ahead reservation may precede its first receipt or follow a previous step's success. */
function validateProgress({ definition, progress }: Goal): void {
  const { completed, pending, lastIntent, outcome } = progress
  if (!Number.isSafeInteger(completed) || completed < 0 || completed > definition.steps.length ||
      (completed === definition.steps.length && (pending !== undefined || outcome !== undefined)) ||
      (pending !== undefined && !validName(pending)) || (lastIntent !== undefined && !validName(lastIntent)) ||
      (completed > 0 && !lastIntent) || (completed === 0 && lastIntent && !outcome && lastIntent !== pending) ||
      (outcome !== undefined && !['failed', 'uncertain'].includes(outcome)) ||
      (outcome === 'uncertain' && (!pending || pending !== lastIntent)) ||
      (outcome === 'failed' && (!lastIntent || pending))) throw new Error('Invalid goal progress')
}

/** Terminal history can be evicted, but a live reservation must still match its exact command. */
function validateEvidence({ definition, progress }: Goal, ledger: Pick<IntentLedger, 'get'>): void {
  const { completed, pending, lastIntent, outcome } = progress
  if (pending) {
    const entry = ledger.get(pending)
    if (!entry && outcome === 'uncertain') return
    if (!entry || entry.intent.agentId !== definition.owner || !matches(definition.steps[completed], entry.intent) ||
        !['accepted', 'overdue', 'in-doubt', 'unknown'].includes(entry.state) ||
        (entry.state === 'unknown' && outcome !== 'uncertain') ||
        ((entry.state === 'accepted' || entry.state === 'overdue') && (pending !== lastIntent || outcome))) {
      throw new Error('Invalid pending goal evidence')
    }
  }
  if (!lastIntent || lastIntent === pending) return
  const previous = ledger.get(lastIntent)
  if (!previous) return
  const failed = outcome === 'failed'
  if (previous.intent.agentId !== definition.owner ||
      !matches(definition.steps[failed ? completed : completed - 1], previous.intent) ||
      (failed ? !['rejected', 'failed'].includes(previous.state) : previous.state !== 'succeeded')) {
    throw new Error('Invalid settled goal evidence')
  }
}

/** Game code assigns the roles, dependency graph and allowed actions. Members never share chat or observations. */
export class GoalBoard {
  private readonly members = new Map<string, string>()
  private readonly goals = new Map<string, Goal>()
  private readonly listeners = new Map<string, Set<() => void>>()

  constructor(members: readonly Member[], definitions: readonly GoalDefinition[]) {
    if (!Array.isArray(members) || !members.length || !Array.isArray(definitions) || definitions.length > 256) throw new TypeError('Invalid goal board')
    for (const { agentId, role } of members) {
      if (!validName(agentId) || !validName(role) || this.members.has(agentId)) throw new TypeError('Invalid member')
      this.members.set(agentId, role)
    }
    for (const definition of definitions) {
      const { id, owner, title, horizon, dependsOn, actorRef, steps } = definition
      if (!validName(id) || this.goals.has(id) || !this.members.has(owner) || !validName(title) ||
          !['short', 'medium', 'long'].includes(horizon) || (actorRef !== undefined && !validName(actorRef)) ||
          (dependsOn !== undefined && (!Array.isArray(dependsOn) || dependsOn.length > definitions.length)) ||
          !Array.isArray(steps) || !steps.length || steps.length > 64 ||
          steps.some(step => !validName(step.action) || !isJsonObject(step.args))) throw new TypeError('Invalid goal definition')
      this.goals.set(id, { definition: structuredClone(definition), progress: { completed: 0 } })
    }
    const visited = new Set<string>()
    const visiting = new Set<string>()
    const check = (id: string) => {
      if (visited.has(id)) return
      const goal = this.goals.get(id)
      if (!goal || visiting.has(id)) throw new TypeError('Missing or cyclic goal dependency')
      visiting.add(id)
      for (const parent of goal.definition.dependsOn ?? []) check(parent)
      visiting.delete(id)
      visited.add(id)
    }
    for (const id of this.goals.keys()) check(id)
  }

  private owned(agentId: string): Goal[] {
    if (!this.members.has(agentId)) throw new Error('Agent is not a board member')
    return [...this.goals.values()].filter(item => item.definition.owner === agentId)
  }

  private state(goal: Goal): 'ready' | 'blocked' | 'pending' | 'completed' | 'failed' | 'uncertain' {
    const { definition, progress } = goal
    if (progress.outcome) return progress.outcome
    if (progress.pending) return 'pending'
    if (progress.completed === definition.steps.length) return 'completed'
    for (const id of definition.dependsOn ?? []) {
      const parent = this.goals.get(id)!
      if (parent.progress.completed < parent.definition.steps.length) return 'blocked'
    }
    return 'ready'
  }

  onChange(agentId: string, wake: () => void): () => void {
    if (!this.members.has(agentId)) throw new Error('Agent is not a board member')
    const listeners = this.listeners.get(agentId) ?? new Set<() => void>()
    this.listeners.set(agentId, listeners)
    listeners.add(wake)
    return () => { listeners.delete(wake) }
  }

  private notify(goal: Goal): void {
    const wake = new Set([goal.definition.owner])
    for (const { definition } of this.goals.values()) {
      if (definition.dependsOn?.includes(goal.definition.id)) wake.add(definition.owner)
    }
    for (const member of wake) for (const fn of this.listeners.get(member) ?? []) fn()
  }

  /** Readiness and next steps are computed from current evidence, not from a model's claim of progress. */
  view(agentId: string, weights: Readonly<Record<string, number>> = {}): JsonObject {
    const goals = this.owned(agentId).map(goal => {
      const { definition, progress } = goal
      const { id, title, horizon, actorRef } = definition
      const state = this.state(goal)
      return { id, title, horizon, state, completed: progress.completed, total: definition.steps.length,
        weight: Object.hasOwn(weights, id) ? weights[id]! : 0,
        ...(actorRef === undefined ? {} : { actorRef }),
        ...(state === 'ready' ? { next: structuredClone(definition.steps[progress.completed]!) } : {}) }
    }).sort((a, b) => b.weight - a.weight)
    return { role: this.members.get(agentId)!, goals }
  }

  /** Reserve a step synchronously on the final admission path, before the write-ahead checkpoint. */
  authorize(command: Move, intentId?: string): boolean {
    const { action, agentId } = command
    if (!this.members.has(agentId)) return false
    if (intentId !== undefined) {
      if (!validName(intentId)) return false
      // A dependency may have completed during the write. Recheck the original step first.
      for (const { definition, progress } of this.goals.values()) {
        if (definition.owner !== agentId) continue
        if (progress.lastIntent === intentId) return false
        if (progress.pending === intentId) return matches(definition.steps[progress.completed], command)
      }
    }
    let governed = false
    for (const goal of this.goals.values()) {
      const { definition, progress } = goal
      if (!definition.steps.some(step => step.action === action)) continue
      governed = true
      if (agentId !== definition.owner) continue
      if (!matches(definition.steps[progress.completed], command)) continue
      if (this.state(goal) !== 'ready') continue
      if (intentId) progress.pending = intentId
      return true
    }
    return !governed
  }

  /** Cancel an unsent reservation without depending on the dispatch promise's next microtask. */
  release(agentId: string, intentId: string): void {
    const goal = this.owned(agentId).find(item => item.progress.pending === intentId)
    if (goal && goal.progress.lastIntent !== intentId) delete goal.progress.pending
  }

  /** A refused send releases its reservation. Only a confirmed success advances a step. */
  record(agentId: string, result: ActionFeedback): GoalTransition[] {
    if (!result.intentId) return []
    const goal = this.owned(agentId).find(item => item.progress.pending === result.intentId)
    if (!goal) return []
    const { definition, progress } = goal
    if (definition.steps[progress.completed]?.action !== result.action) return []
    if (result.state === 'refused') {
      this.release(agentId, result.intentId)
      return []
    }
    const changes: GoalTransition[] = []
    const emit = (status: GoalTransition['status']) => changes.push({ status, completed: progress.completed,
      goalId: definition.id, ...(definition.actorRef === undefined ? {} : { actorRef: definition.actorRef }) })
    if (!progress.lastIntent) emit('started')
    progress.lastIntent = result.intentId
    if (result.state === 'accepted' || result.state === 'overdue') return changes
    if (result.state === 'unknown' || result.state === 'in-doubt') {
      if (!progress.outcome) emit('uncertain')
      progress.outcome = 'uncertain'
      return changes
    }
    delete progress.pending
    if (result.state === 'succeeded') {
      delete progress.outcome
      progress.completed++
      emit(this.state(goal) === 'completed' ? 'completed' : 'progress')
    } else {
      progress.outcome = 'failed'
      emit('failed')
    }
    this.notify(goal)
    return changes
  }

  checkpoint(agentId: string): GoalCheckpoint {
    return structuredClone(this.owned(agentId))
  }

  /** Restore one member atomically. An active shared board can only be reloaded with identical evidence. */
  restore(agentId: string, records: GoalCheckpoint, ledger?: Pick<IntentLedger, 'get'>): void {
    const owned = this.owned(agentId)
    if (!Array.isArray(records) || records.length !== owned.length) throw new Error('Goal checkpoint definition mismatch')
    const byId = new Map(records.map(record => [record.definition.id, record]))
    const claimed = new Set<string>()
    const updates = owned.map(({ definition, progress }) => {
      const saved = byId.get(definition.id)
      if (!saved || !deepEqual(saved.definition, definition, true)) throw new Error('Goal checkpoint definition mismatch')
      validateProgress(saved)
      const { pending, lastIntent } = saved.progress
      // Another owner's checkpoint may load later. This owner's prerequisites are already in this image.
      if (pending || lastIntent) {
        for (const id of definition.dependsOn ?? []) {
          const parent = byId.get(id)
          if (parent && parent.progress.completed !== parent.definition.steps.length) throw new Error('Invalid goal dependency progress')
        }
      }
      for (const id of new Set([pending, lastIntent])) {
        if (id === undefined) continue
        if (claimed.has(id)) throw new Error('Duplicate goal intent')
        claimed.add(id)
      }
      if (ledger) validateEvidence(saved, ledger)
      if ((progress.pending || progress.lastIntent) && !deepEqual(progress, saved.progress, true)) {
        throw new Error('Goal checkpoint conflicts with live progress')
      }
      return structuredClone(saved.progress)
    })
    owned.forEach((goal, index) => { goal.progress = updates[index]! })
  }
}
