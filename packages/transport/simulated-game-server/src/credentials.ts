/**
 * Responsibilities: Check the service credential and the optional control credential of a request in constant time.
 * Contracts: A credential arrives as `Authorization: Bearer <value>` or, for clients that cannot set headers, as the `key` query parameter; the header wins when both are present. `redactUrl` removes the query credential before a URL is logged.
 * Constraints: Credentials are compared by SHA-256 digest with `timingSafeEqual`, so neither their content nor their length leaks through timing. Empty credentials never match.
 */
import { createHash, timingSafeEqual } from 'node:crypto'

/** Query parameter accepted as a credential. */
export const CREDENTIAL_QUERY_PARAMETER = 'key'

/** Shortest credential the server accepts at startup. */
export const MIN_CREDENTIAL_LENGTH = 16

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

const BEARER_PREFIX = 'bearer '

/** Credential presented by a request, if any. */
export function presentedCredential(request: Request): string | undefined {
  const header = request.headers.get('authorization')
  if (header !== null) {
    // Plain string parsing: the header is attacker-controlled, so no backtracking pattern runs over it.
    const value = header.trim()
    if (value.slice(0, BEARER_PREFIX.length).toLowerCase() !== BEARER_PREFIX) return undefined
    const token = value.slice(BEARER_PREFIX.length).trim()
    return token === '' ? undefined : token
  }
  const query = new URL(request.url).searchParams.get(CREDENTIAL_QUERY_PARAMETER)
  return query === null || query === '' ? undefined : query
}

/** Whether `presented` equals `expected`, compared in constant time. */
export function credentialMatches(presented: string | undefined, expected: string): boolean {
  if (presented === undefined || presented === '' || expected === '') return false
  return timingSafeEqual(digest(presented), digest(expected))
}

/** URL text safe for logs: the query credential is replaced. */
export function redactUrl(url: string): string {
  const parsed = new URL(url)
  if (parsed.searchParams.has(CREDENTIAL_QUERY_PARAMETER)) parsed.searchParams.set(CREDENTIAL_QUERY_PARAMETER, 'redacted')
  return `${parsed.pathname}${parsed.search}`
}
