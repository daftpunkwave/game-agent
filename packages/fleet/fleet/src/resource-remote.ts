/**
 * Responsibilities: Expose the generic ResourceCoordinator port over an authenticated HTTP boundary.
 * Contracts: Every mutation is one request with the full reservation or intent identity. The remote server remains the sole authority for capacity and fencing.
 * Constraints: The client does not retry mutations, cache reservations, or interpret resource names. Authentication is supplied by the caller.
 */
import type { CasResourceCoordinator, FencedResourceCoordinator, ResourceCoordinator, ResourceOwner, ResourceOwnerLease, ResourceReservation, ResourceReservationRequest, ResourceReserveResult, ResourceAvailability } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'

const DEFAULT_TIMEOUT_MS = 10_000
const BASE_PATH = '/v1/resources'

type FetchLike = typeof globalThis.fetch

/** Configuration for a remote resource coordinator client. */
export interface HttpResourceCoordinatorOptions {
  readonly baseUrl: string
  readonly headers?: Readonly<Record<string, string>>
  readonly timeoutMs?: number
  readonly fetch?: FetchLike
}

function endpoint(baseUrl: string, operation: string): string {
  let normalized = baseUrl
  while (normalized.endsWith('/')) normalized = normalized.slice(0, -1)
  return `${normalized}${BASE_PATH}/${operation}`
}

function errorCode(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function stableRemoteMessage(code: string, status: number): string {
  if (code === 'RESOURCE_STALE') return 'Resource reservation is stale'
  if (code === 'RESOURCE_OWNER_STALE') return 'Resource owner lease is stale'
  if (code === 'RESOURCE_CAS_CONFLICT') return 'Resource coordinator revision is stale'
  if (code === 'RESOURCE_CAS_UNSUPPORTED') return 'Resource coordinator does not support compare-and-swap'
  if (code === 'RESOURCE_UNAVAILABLE') return 'Resource capacity is unavailable'
  if (code === 'RESOURCE_CAPACITY_CONFLICT') return 'Resource capacity conflicts with current usage'
  if (status >= 500) return 'Resource coordinator request failed'
  return 'Resource coordinator rejected the request'
}

type ResponseValidator<T> = (value: unknown) => value is T

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isOwnerLease(value: unknown): value is ResourceOwnerLease {
  if (!isObject(value)) return false
  return typeof value['agentId'] === 'string' && !!value['agentId'].trim() && typeof value['ownerId'] === 'string' && !!value['ownerId'].trim() &&
    (value['instanceId'] === undefined || (typeof value['instanceId'] === 'string' && !!value['instanceId'].trim())) &&
    Number.isSafeInteger(value['epoch']) && (value['epoch'] as number) >= 0 && Number.isSafeInteger(value['fencingToken']) && (value['fencingToken'] as number) >= 1 &&
    typeof value['leaseUntil'] === 'number' && Number.isFinite(value['leaseUntil'])
}

function isReservation(value: unknown): value is ResourceReservation {
  if (!isObject(value) || typeof value['reservationId'] !== 'string' || !value['reservationId'].trim() || typeof value['agentId'] !== 'string' || !value['agentId'].trim() ||
      typeof value['intentId'] !== 'string' || !value['intentId'].trim() || !Number.isSafeInteger(value['fencingToken']) || (value['fencingToken'] as number) < 1 ||
      typeof value['leaseUntil'] !== 'number' || !Number.isFinite(value['leaseUntil']) || !Array.isArray(value['costs'])) return false
  if (!value['costs'].every(item => isObject(item) && typeof item['resource'] === 'string' && !!item['resource'].trim() && typeof item['amount'] === 'number' && Number.isFinite(item['amount']) && item['amount'] > 0)) return false
  return value['owner'] === undefined || isOwnerLease(value['owner'])
}

function isReserveResult(value: unknown): value is ResourceReserveResult {
  if (!isObject(value) || typeof value['granted'] !== 'boolean') return false
  if (value['granted']) return isReservation(value['reservation'])
  return (value['reason'] === 'invalid' || value['reason'] === 'unavailable') && (value['resource'] === undefined || (typeof value['resource'] === 'string' && !!value['resource'].trim()))
}

function isAvailability(value: unknown): value is ResourceAvailability {
  return isObject(value) && typeof value['resource'] === 'string' && !!value['resource'].trim() &&
    typeof value['capacity'] === 'number' && Number.isFinite(value['capacity']) && value['capacity'] >= 0 &&
    typeof value['reserved'] === 'number' && Number.isFinite(value['reserved']) && value['reserved'] >= 0 &&
    typeof value['available'] === 'number' && Number.isFinite(value['available']) && value['available'] >= 0
}

function isAvailabilityList(value: unknown): value is readonly ResourceAvailability[] {
  return Array.isArray(value) && value.every(isAvailability)
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function nullable<T>(validator: ResponseValidator<T>): ResponseValidator<T | null> {
  return (value: unknown): value is T | null => value === null || validator(value)
}

function isEmptyResponse(value: unknown): value is undefined {
  return value === null || value === undefined
}

function sameOwnerIdentity(left: ResourceOwnerLease | ResourceOwner, right: ResourceOwnerLease | ResourceOwner): boolean {
  return left.agentId === right.agentId && left.ownerId === right.ownerId && left.epoch === right.epoch && (left.instanceId ?? '') === (right.instanceId ?? '')
}

function sameCosts(left: readonly { readonly resource: string; readonly amount: number }[], right: readonly { readonly resource: string; readonly amount: number }[]): boolean {
  if (left.length !== right.length) return false
  const normalize = (items: readonly { readonly resource: string; readonly amount: number }[]) => [...items].sort((a, b) => a.resource.localeCompare(b.resource))
  return normalize(left).every((item, index) => item.resource === normalize(right)[index]?.resource && item.amount === normalize(right)[index]?.amount)
}

function invalidResponse(): GameAgentError {
  return new GameAgentError('Resource coordinator returned an invalid response', 'RESOURCE_HTTP_INVALID_RESPONSE')
}

/** Client adapter for a remote ResourceCoordinator HTTP service. */
export class HttpResourceCoordinator implements FencedResourceCoordinator, CasResourceCoordinator {
  private readonly requestTimeoutMs: number
  private readonly send: FetchLike

  constructor(private readonly options: HttpResourceCoordinatorOptions) {
    if (!options.baseUrl.trim()) throw new RangeError('baseUrl must be non-empty')
    this.requestTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    if (!Number.isFinite(this.requestTimeoutMs) || this.requestTimeoutMs <= 0) throw new RangeError('timeoutMs must be positive')
    this.send = options.fetch ?? globalThis.fetch
  }

  async reserve(request: ResourceReservationRequest): Promise<ResourceReserveResult> {
    const result = await this.call<ResourceReserveResult>('reserve', 'POST', request, isReserveResult)
    if (result.granted && (result.reservation.agentId !== request.agentId || result.reservation.intentId !== request.intentId || !sameCosts(result.reservation.costs, request.costs) ||
      (request.owner === undefined ? result.reservation.owner !== undefined : result.reservation.owner === undefined || !sameOwnerIdentity(result.reservation.owner, request.owner)))) throw invalidResponse()
    return result
  }

  async readRevision(): Promise<number> {
    return this.call<number>('revision', 'GET', undefined, isRevision)
  }

  async reserveAtRevision(request: ResourceReservationRequest, expectedRevision: number): Promise<ResourceReserveResult> {
    const result = await this.call<ResourceReserveResult>('cas/reserve', 'POST', { request, expectedRevision }, isReserveResult)
    if (result.granted && (result.reservation.agentId !== request.agentId || result.reservation.intentId !== request.intentId || !sameCosts(result.reservation.costs, request.costs) ||
      (request.owner === undefined ? result.reservation.owner !== undefined : result.reservation.owner === undefined || !sameOwnerIdentity(result.reservation.owner, request.owner)))) throw invalidResponse()
    return result
  }

  async acquireOwner(owner: ResourceOwner, now: number, leaseMs?: number): Promise<ResourceOwnerLease> {
    const result = await this.call<ResourceOwnerLease>('owner/acquire', 'POST', { owner, now, ...(leaseMs === undefined ? {} : { leaseMs }) }, isOwnerLease)
    if (!sameOwnerIdentity(result, owner)) throw invalidResponse()
    return result
  }

  renewOwner(owner: ResourceOwnerLease, now: number, leaseMs?: number): Promise<ResourceOwnerLease | undefined> {
    return this.call<ResourceOwnerLease | null>('owner/renew', 'POST', { owner, now, ...(leaseMs === undefined ? {} : { leaseMs }) }, nullable(isOwnerLease)).then(value => {
      if (value !== null && !sameOwnerIdentity(value, owner)) throw invalidResponse()
      return value ?? undefined
    })
  }

  async releaseOwner(owner: ResourceOwnerLease): Promise<void> {
    await this.call<undefined>('owner/release', 'POST', owner, isEmptyResponse)
  }

  currentOwner(agentId: string, now: number): Promise<ResourceOwnerLease | undefined> {
    return this.call<ResourceOwnerLease | null>('owner/current', 'POST', { agentId, now }, nullable(isOwnerLease)).then(value => value ?? undefined)
  }

  transfer(agentId: string, intentId: string, owner: ResourceOwnerLease, now: number, leaseMs?: number): Promise<ResourceReservation | undefined> {
    return this.call<ResourceReservation | null>('owner/transfer', 'POST', { agentId, intentId, owner, now, ...(leaseMs === undefined ? {} : { leaseMs }) }, nullable(isReservation)).then(value => {
      if (value !== null && (value.agentId !== agentId || value.intentId !== intentId || value.owner === undefined || !sameOwnerIdentity(value.owner, owner))) throw invalidResponse()
      return value ?? undefined
    })
  }

  async renew(reservation: ResourceReservation, now: number, leaseMs?: number): Promise<ResourceReservation | undefined> {
    return this.call<ResourceReservation | null>('renew', 'POST', { reservation, now, ...(leaseMs === undefined ? {} : { leaseMs }) }, nullable(isReservation)).then(value => {
      if (value !== null && (value.reservationId !== reservation.reservationId || value.agentId !== reservation.agentId || value.intentId !== reservation.intentId || !sameCosts(value.costs, reservation.costs))) throw invalidResponse()
      return value ?? undefined
    })
  }

  async release(reservation: ResourceReservation, _now?: number): Promise<void> {
    await this.call<undefined>('release', 'POST', reservation, isEmptyResponse)
  }

  async commit(reservation: ResourceReservation, _now?: number): Promise<void> {
    await this.call<undefined>('commit', 'POST', reservation, isEmptyResponse)
  }

  recover(agentId: string, intentId: string, now: number, owner?: ResourceOwnerLease): Promise<ResourceReservation | undefined> {
    return this.call<ResourceReservation | null>('recover', 'POST', { agentId, intentId, now, ...(owner === undefined ? {} : { owner }) }, nullable(isReservation)).then(value => {
      if (value !== null && (value.agentId !== agentId || value.intentId !== intentId)) throw invalidResponse()
      return value ?? undefined
    })
  }

  inspect(_now?: number): Promise<readonly ResourceAvailability[]> {
    return this.call<readonly ResourceAvailability[]>('inspect', 'GET', undefined, isAvailabilityList)
  }

  private async call<T>(operation: string, method: 'GET' | 'POST', body: unknown | undefined, validate: ResponseValidator<T>): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.requestTimeoutMs)
    try {
      const response = await this.send(endpoint(this.options.baseUrl, operation), {
        method,
        headers: { accept: 'application/json', ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...(this.options.headers ?? {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      })
      const payload = await response.json().catch(() => undefined) as unknown
      if (!response.ok) {
        const detail = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload as Record<string, unknown> : {}
        const code = errorCode(detail['code'], `RESOURCE_HTTP_${response.status}`)
        throw new GameAgentError(stableRemoteMessage(code, response.status), code)
      }
      if (!validate(payload)) throw new GameAgentError('Resource coordinator returned an invalid response', 'RESOURCE_HTTP_INVALID_RESPONSE')
      return payload
    } catch (error) {
      if (error instanceof GameAgentError) throw error
      if (controller.signal.aborted) throw new GameAgentError('Resource coordinator request timed out', 'RESOURCE_COORDINATOR_TIMEOUT')
      throw new GameAgentError('Resource coordinator request failed', 'RESOURCE_COORDINATOR_UNAVAILABLE')
    } finally {
      clearTimeout(timer)
    }
  }
}

/** HTTP handler options. The authorization hook runs before any coordinator method. */
export interface ResourceCoordinatorHttpHandlerOptions {
  readonly authorize?: (request: Request) => boolean | Promise<boolean>
  readonly basePath?: string
  /** Authoritative server clock used for all lease decisions. */
  readonly now?: () => number
  /** Receive server-side diagnostics without exposing them on the wire. */
  readonly onError?: (error: unknown) => void
}

function json(status: number, value: unknown): Response {
  return Response.json(value === undefined ? null : value, { status, headers: { 'cache-control': 'no-store' } })
}

function asObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new GameAgentError('Resource coordinator request must be an object', 'RESOURCE_HTTP_INVALID_REQUEST')
  return value as Record<string, unknown>
}

function failureStatus(code: string): number {
  if (code === 'RESOURCE_STALE' || code === 'RESOURCE_OWNER_STALE' || code === 'RESOURCE_UNAVAILABLE' || code === 'RESOURCE_CAPACITY_CONFLICT' || code === 'RESOURCE_CAS_CONFLICT') return 409
  if (code === 'RESOURCE_OWNER_UNSUPPORTED' || code === 'RESOURCE_CAS_UNSUPPORTED') return 501
  if (code.startsWith('INVALID_') || code.startsWith('RESOURCE_OWNER_INVALID') || code.startsWith('RESOURCE_HTTP_INVALID')) return 400
  return 500
}

/** Create a framework-neutral Web Request handler for the remote coordinator. */
export function createResourceCoordinatorHttpHandler(coordinator: ResourceCoordinator, options: ResourceCoordinatorHttpHandlerOptions = {}): (request: Request) => Promise<Response> {
  const basePath = options.basePath ?? BASE_PATH
  const now = options.now ?? (() => Date.now())
  const failureResponse = (error: unknown): Response => {
    options.onError?.(error)
    const failure = error instanceof GameAgentError ? error : new GameAgentError('Resource coordinator request failed', 'RESOURCE_COORDINATOR_FAILED')
    const status = failureStatus(failure.code)
    return json(status, { code: failure.code, message: stableRemoteMessage(failure.code, status) })
  }
  return async request => {
    if (options.authorize !== undefined) {
      try {
        if (!await options.authorize(request)) return json(401, { code: 'RESOURCE_HTTP_UNAUTHORIZED', message: 'resource coordinator authorization failed' })
      } catch (error) {
        return failureResponse(error)
      }
    }
    const url = new URL(request.url)
    if (url.pathname === `${basePath}/inspect` && request.method === 'GET') {
      try { return json(200, await coordinator.inspect(now())) } catch (error) { return failureResponse(error) }
    }
    if (url.pathname === `${basePath}/revision` && request.method === 'GET') {
      try {
        const readRevision = (coordinator as Partial<CasResourceCoordinator>).readRevision
        if (readRevision === undefined) throw new GameAgentError('Coordinator does not support compare-and-swap revisions', 'RESOURCE_CAS_UNSUPPORTED')
        return json(200, await readRevision.call(coordinator))
      } catch (error) { return failureResponse(error) }
    }
    if (request.method !== 'POST' || !url.pathname.startsWith(`${basePath}/`)) return json(404, { code: 'RESOURCE_HTTP_NOT_FOUND', message: 'resource coordinator route not found' })
    const operation = url.pathname.slice(`${basePath}/`.length)
    let body: Record<string, unknown>
    try { body = asObject(await request.json().catch(() => undefined)) } catch (error) { return failureResponse(error) }
    try {
      switch (operation) {
        case 'reserve': return json(200, await coordinator.reserve({ ...(body as unknown as ResourceReservationRequest), now: now() }))
        case 'cas/reserve': {
          const reserveAtRevision = (coordinator as Partial<CasResourceCoordinator>).reserveAtRevision
          if (reserveAtRevision === undefined) throw new GameAgentError('Coordinator does not support compare-and-swap reservations', 'RESOURCE_CAS_UNSUPPORTED')
          const request = asObject(body['request']) as unknown as ResourceReservationRequest
          const expectedRevision = body['expectedRevision']
          if (!isRevision(expectedRevision)) throw new GameAgentError('Resource coordinator revision is invalid', 'RESOURCE_HTTP_INVALID_REQUEST')
          return json(200, await reserveAtRevision.call(coordinator, { ...request, now: now() }, expectedRevision))
        }
        case 'owner/acquire': {
          const acquire = (coordinator as Partial<FencedResourceCoordinator>).acquireOwner
          if (acquire === undefined) throw new GameAgentError('Coordinator does not support owner fencing', 'RESOURCE_OWNER_UNSUPPORTED')
          return json(200, await acquire.call(coordinator, body['owner'] as ResourceOwner, now(), body['leaseMs'] as number | undefined))
        }
        case 'owner/renew': {
          const renew = (coordinator as Partial<FencedResourceCoordinator>).renewOwner
          if (renew === undefined) throw new GameAgentError('Coordinator does not support owner fencing', 'RESOURCE_OWNER_UNSUPPORTED')
          return json(200, await renew.call(coordinator, body['owner'] as ResourceOwnerLease, now(), body['leaseMs'] as number | undefined))
        }
        case 'owner/release': {
          const owner = (coordinator as Partial<FencedResourceCoordinator>).releaseOwner
          if (owner === undefined) throw new GameAgentError('Coordinator does not support owner fencing', 'RESOURCE_OWNER_UNSUPPORTED')
          await owner.call(coordinator, body as unknown as ResourceOwnerLease)
          return json(200, null)
        }
        case 'owner/current': {
          const current = (coordinator as Partial<FencedResourceCoordinator>).currentOwner
          if (current === undefined) throw new GameAgentError('Coordinator does not support owner fencing', 'RESOURCE_OWNER_UNSUPPORTED')
          return json(200, await current.call(coordinator, body['agentId'] as string, now()))
        }
        case 'owner/transfer': {
          const transfer = (coordinator as Partial<FencedResourceCoordinator>).transfer
          if (transfer === undefined) throw new GameAgentError('Coordinator does not support owner transfer', 'RESOURCE_OWNER_UNSUPPORTED')
          return json(200, await transfer.call(coordinator, body['agentId'] as string, body['intentId'] as string, body['owner'] as ResourceOwnerLease, now(), body['leaseMs'] as number | undefined))
        }
        case 'renew': {
          const reservation = body['reservation'] as ResourceReservation
          return json(200, await coordinator.renew(reservation, now(), body['leaseMs'] as number | undefined))
        }
        case 'release': await coordinator.release(body as unknown as ResourceReservation, now()); return json(200, null)
        case 'commit': await coordinator.commit(body as unknown as ResourceReservation, now()); return json(200, null)
        case 'recover': return json(200, await coordinator.recover(body['agentId'] as string, body['intentId'] as string, now(), body['owner'] as ResourceOwnerLease | undefined))
        default: return json(404, { code: 'RESOURCE_HTTP_NOT_FOUND', message: 'resource coordinator operation not found' })
      }
    } catch (error) {
      return failureResponse(error)
    }
  }
}
