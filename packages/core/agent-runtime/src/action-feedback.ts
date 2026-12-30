/**
 * Responsibilities: Keep an NPC's recent public action evidence and update outstanding tree handles.
 * Contracts: One current record per intent, even when the originating node has been replaced.
 * Constraints: Never retain raw receipts here. Only unsettled intents outlive the bounded window.
 */
import type { ActionFeedback } from '@game-agent/contracts'

/** A handle stays current even if other actions evict this one from the prompt. */
export interface ActionProgress {
  current: ActionFeedback
}

/** Recent evidence is ordered by the last update, oldest first. */
export class ActionHistory {
  private readonly recent: ActionProgress[] = []
  private readonly pending = new Map<string, ActionProgress>()

  constructor(private readonly limit: number) {
    if (!Number.isSafeInteger(limit) || limit < 0) throw new RangeError('recentActionLimit must be a nonnegative integer')
  }

  /** Link a receipt, event or query to the original proposal without exposing a transport id. */
  record(feedback: ActionFeedback): ActionProgress {
    const { intentId, state } = feedback
    const previous = intentId === undefined ? undefined : this.pending.get(intentId)
    const progress = previous ?? { current: feedback }
    if (previous !== undefined) {
      const { origin } = previous.current
      progress.current = origin === undefined ? feedback : { ...feedback, origin }
      const index = this.recent.indexOf(previous)
      if (index >= 0) this.recent.splice(index, 1)
    }
    if (intentId !== undefined) {
      if (state === 'accepted' || state === 'overdue' || state === 'in-doubt') this.pending.set(intentId, progress)
      else this.pending.delete(intentId)
    }
    if (this.limit > 0) {
      this.recent.push(progress)
      if (this.recent.length > this.limit) this.recent.shift()
    }
    return progress
  }

  /** A new session restarts turn numbering. Keep the game evidence and retire old turn coordinates. */
  detachSession(): void {
    for (const progress of new Set([...this.recent, ...this.pending.values()])) {
      const { origin, ...evidence } = progress.current
      if (origin !== undefined) progress.current = evidence
    }
  }

  /** Return a detached view, including only the latest state for each intent. */
  snapshot(): readonly ActionFeedback[] {
    return this.recent.map(({ current }) => structuredClone(current))
  }
}
