/**
 * Bound waits in Agent setup and proposal turns even when an external
 * provider ignores cancellation. Late completions cannot enter the loop.
 * @module
 */
import type { SessionId } from '@game-agent/session'

/** Preserve the setup failure message when the caller supplies a creation id. */
export async function raceAbort<T>(operation: PromiseLike<T> | T, signal: AbortSignal, creationId?: SessionId): Promise<T> {
  const toAbortError = (): unknown => creationId === undefined || signal.reason instanceof Error
    ? signal.reason
    : new Error(`agent "${creationId}" creation aborted`, { cause: signal.reason })
  const aborted = Promise.withResolvers<never>()
  const listener = (): void => { aborted.reject(toAbortError()) }
  if (signal.aborted) listener()
  else signal.addEventListener('abort', listener, { once: true })
  try {
    return await Promise.race([aborted.promise, Promise.resolve(operation)])
  } finally {
    signal.removeEventListener('abort', listener)
  }
}
