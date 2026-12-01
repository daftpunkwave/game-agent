/**
 * Responsibilities: Keep one account's events in an append-only log addressed by a monotonic sequence, so clients read pages after a cursor and can re-read them after reconnecting.
 * Contracts: The cursor is the sequence of the last event a client has read (`null` before the first read). Reading never consumes events; the same cursor returns the same page until retention drops them. `gap` is true when events the cursor had not yet seen were dropped, or when the cursor does not belong to this log (for example after a server restart); the page then restarts at the oldest retained event.
 * Constraints: Bounded memory: at most `retention` events are kept; dropping is the only mutation besides appending.
 */
import type { RawGameEvent } from '@game-agent/contracts'

/** An event as the game reports it to the account that sees it. */
export type GameEventRecord = Omit<RawGameEvent, 'agentId'>

/** One page read from the log. */
export interface GameEventPage {
  readonly events: readonly GameEventRecord[]
  /** Cursor to send with the next read. */
  readonly cursor: number
  /** Whether more events follow the returned page. */
  readonly hasMore: boolean
  /** Whether events between the given cursor and this page are missing. */
  readonly gap: boolean
}

/** Append-only, cursor-addressed event log of one account. */
export class EventLog {
  private readonly retention: number
  private entries: GameEventRecord[] = []
  /** Sequence of `entries[0]`. */
  private firstSequence = 1

  /** @param retention - maximum number of events kept. */
  constructor(retention: number) {
    this.retention = Math.max(1, Math.floor(retention))
  }

  /** Sequence of the newest event, or 0 when nothing was appended. */
  get lastSequence(): number {
    return this.firstSequence + this.entries.length - 1
  }

  /** Append one event and return its sequence. */
  append(event: GameEventRecord): number {
    this.entries.push(event)
    const overflow = this.entries.length - this.retention
    if (overflow > 0) {
      // Drop in batches so appends stay amortized O(1) instead of shifting on every call.
      if (overflow >= Math.max(1, this.retention >> 3)) {
        this.entries = this.entries.slice(overflow)
        this.firstSequence += overflow
      }
    }
    return this.lastSequence
  }

  /**
   * Read up to `limit` events after `cursor`.
   * @param cursor - last sequence already read, or `null` to start at the oldest retained event.
   * @param limit - maximum events returned.
   */
  read(cursor: number | null, limit: number): GameEventPage {
    const overflow = Math.max(0, this.entries.length - this.retention)
    const oldest = this.firstSequence + overflow
    const last = this.lastSequence
    const foreign = cursor !== null && cursor > last
    const missed = cursor !== null && !foreign && cursor < oldest - 1
    const start = cursor === null || foreign ? oldest : Math.max(cursor + 1, oldest)
    const from = start - this.firstSequence
    const count = Math.max(0, Math.min(Math.floor(limit), last - start + 1))
    const events = this.entries.slice(from, from + count)
    const end = start + count - 1
    return {
      events,
      cursor: count > 0 ? end : foreign ? last : (cursor ?? oldest - 1),
      hasMore: end < last,
      gap: foreign || missed,
    }
  }
}
