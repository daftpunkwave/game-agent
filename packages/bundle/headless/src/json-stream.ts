/**
 * `--json` run projection: a bounded, ordered event stream derived from one
 * Agent's durable Session events. Every projected event is a commit point:
 * text and reasoning come from committed `assistant/message` content, never
 * from a live attempt that may still be retried or discarded, so the stream
 * never carries content the durable log does not contain. The per-event
 * vocabulary and the line bound live in `@game-agent/session-run-events`,
 * shared with remote clients; this module owns the Agent subscription, the
 * opening `session` event, and the lossless terminal `final` event.
 * @module @game-agent/headless/json-stream
 */

import type { Context } from '@game-agent/kernel'
import type { Agent } from '@game-agent/agent'
import type { SessionEvent } from '@game-agent/session'
import { boundJsonLine, createRunEventProjector, MAX_STRING_BYTES } from '@game-agent/session-run-events'

export { boundJsonLine, MAX_EVENT_BYTES, MAX_STRING_BYTES } from '@game-agent/session-run-events'

/** The stdout sink a projection writes newline-delimited events to. */
export interface JsonSink {
  /** Write one chunk of the event stream. */
  write(chunk: string): unknown
}

/** Tunables for {@link projectJsonRun}; every field defaults. */
export interface JsonProjectionOptions {
  /** Working directory reported by the opening `session` event. */
  cwd?: string
  /** Per-string and per-key byte cap; longer values are truncated and flagged. */
  maxStringBytes?: number
}

/** The live handle of one `--json` projection. */
export interface JsonProjection {
  /** Write the answer and durable turn reason; omission reports no terminal turn. */
  finish(text: string, reason?: SessionEvent<'turn/end'>['data']['reason']): void
  /** Stop observing the Session. */
  dispose(): void
}

/**
 * Project one Agent's run as newline-delimited JSON on `sink`.
 *
 * The opening `session` event is written before the subscription starts, so a
 * caller must invoke this before submitting the task. Text and reasoning are
 * emitted only when the step's `assistant/message` commits them, and the
 * terminal `final` event carries the exact Session identity, the durable turn
 * reason (null without a terminal turn), and the lossless answer. It is not bounded.
 * Tool results include any durable structured error under the ordinary output bounds.
 * @param ctx - plugin context carrying the live Session feed.
 * @param agent - the exact Agent whose events belong to this invocation.
 * @param sink - stdout sink receiving one JSON object per line.
 * @param options - projection tunables.
 * @returns the projection handle that finishes or disposes the stream.
 */
export function projectJsonRun(
  ctx: Context,
  agent: Agent,
  sink: JsonSink,
  options: JsonProjectionOptions = {},
): JsonProjection {
  const maxStringBytes = options.maxStringBytes ?? MAX_STRING_BYTES
  const projector = createRunEventProjector()
  let disposed = false

  const write = (event: Record<string, unknown>): void => {
    sink.write(`${boundJsonLine(event, maxStringBytes)}\n`)
  }

  const onSessionEvent = (session: unknown, event: SessionEvent): void => {
    if (session !== agent.session) return
    for (const projected of projector.project(event)) write(projected)
  }

  write({ type: 'session', sessionId: agent.id, cwd: options.cwd ?? process.cwd() })
  const stopSession = ctx.on('session/event', onSessionEvent)

  return {
    finish(text: string, reason?: SessionEvent<'turn/end'>['data']['reason']): void {
      // The answer is the lossless terminal contract, so it is not truncated.
      if (disposed) return
      sink.write(`${JSON.stringify({ type: 'final', sessionId: agent.id, reason: reason ?? null, text })}\n`)
    },
    dispose(): void {
      disposed = true
      stopSession()
    },
  }
}
