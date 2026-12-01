/**
 * Responsibilities: Route HTTP requests of the simulated game server: per-account MCP endpoints, the service API (account directory and account data), and the clock control API.
 * Contracts:
 *   - `POST /accounts/{accountId}/mcp`: MCP for that account; service credential required.
 *   - `GET /service/accounts`; `GET /service/accounts/{id}/data[?namespace=]`; `GET|PUT|DELETE /service/accounts/{id}/data/{namespace}/{key}`: service credential required. PUT takes `{ value, expectedRevision? }`; DELETE takes `?expectedRevision=`.
 *   - `GET|POST /control/clock`: control credential required; POST takes `{ rate?, paused?, stepMs? }`. Absent unless a control credential is configured.
 *   Errors are JSON `{ error: { code, message } }` with 400, 401, 404, 405, 409, 413, 421 (set by the listener), or 500. Unknown accounts answer 404 only after the credential is accepted, so the directory cannot be probed anonymously.
 * Constraints: Pure `Request` to `Response`; sockets, host checks, and body limits belong to the listener. Error bodies never echo credentials.
 */
import type { JsonObject, JsonValue } from '@game-agent/contracts'
import { isJsonObject } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { McpGameHandler } from '@game-agent/mcp-game-server'
import type { AccountDataStore, GameClock, GameWorld } from '@game-agent/simulated-game'
import { credentialMatches, presentedCredential } from './credentials.ts'

/** Collaborators of the router. */
export interface RouterDependencies {
  readonly world: GameWorld
  readonly clock: GameClock
  readonly mcp: McpGameHandler
  readonly accountData: AccountDataStore
  readonly serviceCredential: string
  /** Absent disables the control API. */
  readonly controlCredential?: string
  /** Called after the clock changes so the server can reschedule its wake-up. */
  readonly onClockChanged?: () => void
}

/** Error answered with a status code and a stable error code. */
export class HttpError extends GameAgentError {
  readonly status: number
  constructor(status: number, code: string, message: string) {
    super(message, code)
    this.status = status
  }
}

const STATUS_BY_CODE: Readonly<Record<string, number>> = {
  ACCOUNT_DATA_INVALID: 400,
  ACCOUNT_DATA_CONFLICT: 409,
  ACCOUNT_DATA_TOO_LARGE: 413,
  SIM_CLOCK_INVALID: 400,
}

function json(status: number, body: JsonValue): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })
}

/** JSON error response for a thrown value; unexpected errors become a generic 500. */
export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) return json(error.status, { error: { code: error.code, message: error.message } })
  if (error instanceof GameAgentError && STATUS_BY_CODE[error.code] !== undefined) {
    return json(STATUS_BY_CODE[error.code] as number, { error: { code: error.code, message: error.message } })
  }
  return json(500, { error: { code: 'INTERNAL', message: 'internal error' } })
}

async function readJsonBody(request: Request): Promise<JsonObject> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new HttpError(400, 'BAD_REQUEST', 'the request body must be JSON')
  }
  if (!isJsonObject(body)) throw new HttpError(400, 'BAD_REQUEST', 'the request body must be a JSON object')
  return body
}

function optionalRevision(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const revision = typeof value === 'string' ? Number(value) : value
  if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0) throw new HttpError(400, 'BAD_REQUEST', 'expectedRevision must be a non-negative integer')
  return revision
}

function segment(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new HttpError(400, 'BAD_REQUEST', 'the path is not valid')
  }
}

/** Create the request router. */
export function createRouter(deps: RouterDependencies): (request: Request) => Promise<Response> {
  const requireService = (request: Request): void => {
    if (!credentialMatches(presentedCredential(request), deps.serviceCredential)) throw new HttpError(401, 'UNAUTHORIZED', 'a valid service credential is required')
  }
  const requireAccount = (accountId: string): void => {
    if (deps.world.profile(accountId) === undefined) throw new HttpError(404, 'UNKNOWN_ACCOUNT', 'the account is not in the directory')
  }

  const accountData = async (request: Request, accountId: string, rest: string[]): Promise<Response> => {
    const url = new URL(request.url)
    if (rest.length === 0) {
      if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use GET')
      const namespace = url.searchParams.get('namespace') ?? undefined
      return json(200, { accountId, entries: (await deps.accountData.list(accountId, namespace)) as unknown as JsonValue })
    }
    if (rest.length !== 2) throw new HttpError(404, 'NOT_FOUND', 'unknown path')
    const [namespace, key] = rest.map(segment) as [string, string]
    switch (request.method) {
      case 'GET': {
        const entry = await deps.accountData.get(accountId, namespace, key)
        if (entry === undefined) throw new HttpError(404, 'NOT_FOUND', 'no such entry')
        return json(200, { accountId, ...entry } as unknown as JsonValue)
      }
      case 'PUT': {
        const body = await readJsonBody(request)
        if (!('value' in body)) throw new HttpError(400, 'BAD_REQUEST', 'the body must contain "value"')
        const entry = await deps.accountData.put(accountId, namespace, key, body['value'] as JsonValue, optionalRevision(body['expectedRevision']))
        return json(200, { accountId, ...entry } as unknown as JsonValue)
      }
      case 'DELETE': {
        const removed = await deps.accountData.delete(accountId, namespace, key, optionalRevision(url.searchParams.get('expectedRevision') ?? undefined))
        if (!removed) throw new HttpError(404, 'NOT_FOUND', 'no such entry')
        return json(200, { accountId, namespace, key, deleted: true })
      }
      default:
        throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use GET, PUT, or DELETE')
    }
  }

  const control = async (request: Request): Promise<Response> => {
    const expected = deps.controlCredential
    if (expected === undefined) throw new HttpError(404, 'NOT_FOUND', 'unknown path')
    if (!credentialMatches(presentedCredential(request), expected)) throw new HttpError(401, 'UNAUTHORIZED', 'a valid control credential is required')
    if (request.method === 'POST') {
      const body = await readJsonBody(request)
      const rate = body['rate']
      const paused = body['paused']
      const stepMs = body['stepMs']
      if (rate !== undefined && typeof rate !== 'number') throw new HttpError(400, 'BAD_REQUEST', 'rate must be a number')
      if (paused !== undefined && typeof paused !== 'boolean') throw new HttpError(400, 'BAD_REQUEST', 'paused must be a boolean')
      if (stepMs !== undefined && typeof stepMs !== 'number') throw new HttpError(400, 'BAD_REQUEST', 'stepMs must be a number')
      deps.world.advance()
      if (typeof rate === 'number') deps.clock.setRate(rate)
      if (paused === true) deps.clock.pause()
      if (paused === false) deps.clock.resume()
      if (typeof stepMs === 'number') deps.clock.step(stepMs)
      deps.world.advance()
      deps.onClockChanged?.()
    } else if (request.method !== 'GET') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use GET or POST')
    }
    return json(200, { ...deps.clock.status() })
  }

  return async (request) => {
    try {
      const parts = new URL(request.url).pathname.split('/').filter((part) => part !== '')
      if (parts[0] === 'accounts' && parts.length === 3 && parts[2] === 'mcp') {
        requireService(request)
        const accountId = segment(parts[1] as string)
        requireAccount(accountId)
        return await deps.mcp.handle(request, accountId)
      }
      if (parts[0] === 'service' && parts[1] === 'accounts') {
        requireService(request)
        if (parts.length === 2) {
          if (request.method !== 'GET') throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'use GET')
          const accounts = deps.world.accountIds().map((accountId) => {
            const profile = deps.world.profile(accountId)
            return { accountId, displayName: profile?.displayName ?? accountId, alliance: profile?.alliance ?? null }
          })
          return json(200, { accounts })
        }
        if (parts.length >= 4 && parts[3] === 'data') {
          const accountId = segment(parts[2] as string)
          requireAccount(accountId)
          return await accountData(request, accountId, parts.slice(4))
        }
      }
      if (parts[0] === 'control' && parts[1] === 'clock' && parts.length === 2) return await control(request)
      throw new HttpError(404, 'NOT_FOUND', 'unknown path')
    } catch (error) {
      return errorResponse(error)
    }
  }
}
