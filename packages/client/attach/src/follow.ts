/**
 * Responsibilities: Follow one Session across connection generations and deliver each durable event exactly once.
 * Contracts: `followSession` opens `session/follow` through the reconnecting `$stream` supervisor (or reopens it by
 *   hand on a passive connection). Each generation starts with a snapshot; events whose `seq` is at or below the
 *   highest delivered `seq` are skipped, and when the snapshot starts after a gap the missing events are paged back
 *   with `session/events` (at most `MAX_BACKFILL_EVENTS`; beyond that a `gap` is reported). `onEvent` receives events
 *   in `seq` order; `onAttached` fires once per generation, and optional `onSnapshot` fires after its records deliver.
 *   A `session/not-found` failure throws `AttachError` with exit code 4. The returned handle stops following.
 * Constraints: Live assistant stream fragments are not requested: only committed events are delivered, so a retried
 *   attempt never shows. The follow is passive (`activate` is not set) and does not wake the Session.
 */
import type { Context } from '@game-agent/kernel'
import type {
  SessionEventsPage, SessionFollowFrame, SessionHistoryRecord, SessionWireEvent,
} from '@game-agent/api-session-controller/types'
import { isRemoteStreamCarrierFailure, RemoteStreamCarrierError } from '@game-agent/api-remote-gateway/client'
import type { SessionId } from '@game-agent/session/types'
import { remoteErrorOf, type RemoteResult } from '@game-agent/typert-protocol'
import { AttachError } from './errors.ts'

/** Most events paged back to close a reconnection gap before reporting it instead. */
export const MAX_BACKFILL_EVENTS = 1000

/** Messages of recent history shown when following starts. */
const DEFAULT_HISTORY_MESSAGES = 20

/** Callbacks of one follow. */
export interface FollowHandlers {
  /** One durable event, in `seq` order, never twice. */
  onEvent(event: SessionWireEvent): void
  /** A generation opened: `first` for the first one; `cursor` is the log cut its snapshot covered. */
  onAttached(info: { readonly first: boolean; readonly cursor: number; readonly cwd?: string }): void
  /** The opening snapshot's records have been delivered. */
  onSnapshot?(): void
  /** Events between two `seq` values could not be paged back. */
  onGap(afterSeq: number, beforeSeq: number): void
  /** The current generation was lost and a replacement is being opened. */
  onInterrupted(): void
}

/** A running follow. */
export interface FollowHandle {
  /** Settles when following stops: by `stop()`, or rejects with a terminal failure. */
  readonly done: Promise<void>
  /** Stop following. */
  stop(): Promise<void>
}

/** Options of {@link followSession}. */
export interface FollowOptions {
  /** Whether the connection can use the reconnecting `$stream` supervisor (`interactions=answer`). */
  readonly supervised: boolean
  /** Messages of recent history to show first. */
  readonly historyMessages?: number
  /** Maximum older events paged back after a reconnect; defaults to `MAX_BACKFILL_EVENTS`. */
  readonly maxBackfillEvents?: number
}

function eventsOf(records: readonly SessionHistoryRecord[]): SessionWireEvent[] {
  return records.map(record => record.event)
}

function unwrap<T>(result: RemoteResult<T>): T {
  if (result.ok) return result.value
  throw result.error
}

function notFound(sessionId: SessionId): AttachError {
  return new AttachError(`session ${sessionId} not found on this host`, 4)
}

/**
 * Follow one Session.
 * @param ctx - client Context with the session namespace mounted.
 * @param sessionId - the Session to follow.
 * @param handlers - event delivery and lifecycle callbacks.
 * @param options - supervision and history size.
 * @returns the running follow.
 */
export function followSession(ctx: Context, sessionId: SessionId, handlers: FollowHandlers, options: FollowOptions): FollowHandle {
  const address = { kind: 'session' as const, sessionId }
  const maxMessages = options.historyMessages ?? DEFAULT_HISTORY_MESSAGES
  const maxBackfillEvents = options.maxBackfillEvents ?? MAX_BACKFILL_EVENTS
  if (!Number.isSafeInteger(maxBackfillEvents) || maxBackfillEvents < 1) {
    throw new RangeError('maxBackfillEvents must be a positive safe integer')
  }
  let delivered = -1
  let generations = 0
  const stopper = new AbortController()

  const deliver = (event: SessionWireEvent): void => {
    if (event.seq <= delivered) return
    delivered = event.seq
    handlers.onEvent(event)
  }

  /** Page back from the snapshot's first event to the last delivered one. */
  const backfill = async (firstSnapshotSeq: number, cursor: number, signal: AbortSignal): Promise<void> => {
    const missing: SessionWireEvent[] = []
    let before = firstSnapshotSeq
    while (before > delivered + 1 && missing.length < maxBackfillEvents) {
      const page: SessionEventsPage = unwrap(await ctx.remote.session.events({ address, throughSeq: cursor, beforeSeq: before }, signal))
      const events = eventsOf(page.records).filter(event => event.seq > delivered && event.seq < before)
      const remaining = maxBackfillEvents - missing.length
      missing.unshift(...events.length > remaining ? events.slice(-remaining) : events)
      const oldest = page.records[0]?.event.seq
      if (oldest === undefined || oldest >= before || !page.hasMore) break
      before = oldest
    }
    const reached = missing[0]?.seq ?? firstSnapshotSeq
    if (reached > delivered + 1) handlers.onGap(delivered, reached)
    for (const event of missing) deliver(event)
  }

  const openSnapshot = async (frame: Extract<SessionFollowFrame, { type: 'snapshot' }>, signal: AbortSignal): Promise<void> => {
    const first = generations === 0
    generations += 1
    const events = eventsOf(frame.records)
    const firstSeq = events[0]?.seq
    if (!first && firstSeq !== undefined && firstSeq > delivered + 1) await backfill(firstSeq, frame.cursor, signal)
    handlers.onAttached({ first, cursor: frame.cursor, ...frame.header.cwd === undefined ? {} : { cwd: frame.header.cwd } })
    for (const event of events) deliver(event)
    handlers.onSnapshot?.()
    // An empty snapshot after events were delivered still covers them up to its cursor.
  }

  const consume = async (frame: SessionFollowFrame, signal: AbortSignal): Promise<void> => {
    if (frame.type === 'snapshot') await openSnapshot(frame, signal)
    else if (frame.type === 'event') deliver(frame.event)
  }

  const supervised = async (): Promise<void> => {
    const stream = ctx.remote.$stream<SessionFollowFrame>({
      name: `attach follow ${sessionId}`,
      open: signal => ctx.remote.session.follow({ address, maxMessages }, signal),
      // A follow never ends on its own; an end after the opening snapshot is a lost carrier, so reopen.
      ended: accepted => accepted ? new RemoteStreamCarrierError('session follow ended') : new Error('session follow ended before its snapshot'),
      carrierFailed: () => { if (generations > 0) handlers.onInterrupted() },
    })
    stopper.signal.addEventListener('abort', () => { void stream.dispose() }, { once: true })
    for await (const item of stream) {
      await consume(item.value, item.signal)
      if (item.value.type === 'snapshot') item.accept()
    }
  }

  const passive = async (): Promise<void> => {
    while (!stopper.signal.aborted) {
      try {
        for await (const frame of ctx.remote.session.follow({ address, maxMessages }, stopper.signal)) await consume(frame, stopper.signal)
        if (stopper.signal.aborted) return
      } catch (error) {
        if (stopper.signal.aborted) return
        // A host answer is terminal; a lost carrier (or a socket error without a host answer) reopens.
        if (remoteErrorOf(error) !== undefined && !isRemoteStreamCarrierFailure(error)) throw error
      }
      if (generations > 0) handlers.onInterrupted()
      await new Promise(resolve => setTimeout(resolve, 500))
    }
  }

  const done = (options.supervised ? supervised() : passive()).catch((error: unknown) => {
    if (stopper.signal.aborted) return
    if (remoteErrorOf(error)?.code === 'session/not-found') throw notFound(sessionId)
    throw error
  })
  return {
    done,
    async stop(): Promise<void> {
      stopper.abort(new Error('attach stopped following'))
      await done.catch(() => undefined)
    },
  }
}
