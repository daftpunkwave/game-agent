/** Deterministic serialization of credential headers for credential-scoped caches. @module llm-messages/auth-headers */
import { compareCodeUnits } from '@game-agent/kit'


/**
 * Serialize credential headers so caches scoped by credential digest the same
 * credential to the same value whatever the header order. The result is hash
 * input only: never persist or log it.
 * @param headers - credential headers of one request.
 * @returns a stable string representation of the headers.
 */
export function serializeAuthHeaders(headers: Readonly<Record<string, string>>): string {
  return JSON.stringify(Object.entries(headers).sort(([left], [right]) => compareCodeUnits(left, right)))
}
