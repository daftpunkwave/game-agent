/**
 * Responsibilities: Define the game-independent contract for reserving shared resources across agent runtimes.
 * Contracts: A reservation is fenced by its token and intent id. Coordinators must make reserve, release, renew, and commit atomic.
 * Constraints: Resource names and quantities come from game action metadata. This module has no storage, transport, or game rules.
 */

/** A normalized quantity needed by an action. */
export interface ResourceCost {
  readonly resource: string
  readonly amount: number
}

/** Identity used to fence one runtime owner across hosts. */
export interface ResourceOwner {
  readonly agentId: string
  readonly ownerId: string
  readonly epoch: number
  /** Process incarnation identifier. Older coordinators may omit this field. */
  readonly instanceId?: string
}

/** Lease returned by a coordinator after an owner claim. */
export interface ResourceOwnerLease extends ResourceOwner {
  readonly fencingToken: number
  readonly leaseUntil: number
}

/** Validate an owner lease at an untrusted protocol boundary. */
export function isResourceOwnerLease(value: unknown): value is ResourceOwnerLease {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const owner = value as Partial<ResourceOwnerLease>
  return typeof owner.agentId === 'string' && !!owner.agentId.trim() && typeof owner.ownerId === 'string' && !!owner.ownerId.trim() &&
    (owner.instanceId === undefined || (typeof owner.instanceId === 'string' && !!owner.instanceId.trim())) &&
    typeof owner.epoch === 'number' && Number.isSafeInteger(owner.epoch) && owner.epoch >= 0 && typeof owner.fencingToken === 'number' && Number.isSafeInteger(owner.fencingToken) && owner.fencingToken >= 1 &&
    typeof owner.leaseUntil === 'number' && Number.isFinite(owner.leaseUntil)
}

/** A request to reserve shared capacity before dispatching one intent. */
export interface ResourceReservationRequest {
  readonly agentId: string
  readonly intentId: string
  readonly costs: readonly ResourceCost[]
  readonly now: number
  readonly leaseMs?: number
  /** Optional owner fence. A coordinator that supports owner fencing rejects stale owners. */
  readonly owner?: ResourceOwnerLease
}

/** A fencing token returned by a coordinator. */
export interface ResourceReservation {
  readonly reservationId: string
  readonly agentId: string
  readonly intentId: string
  readonly costs: readonly ResourceCost[]
  readonly fencingToken: number
  readonly leaseUntil: number
  readonly owner?: ResourceOwnerLease
}

/** The result of one atomic reservation attempt. */
export type ResourceReserveResult =
  | { readonly granted: true; readonly reservation: ResourceReservation }
  | { readonly granted: false; readonly reason: 'unavailable' | 'invalid'; readonly resource?: string }

/** A current aggregate view for monitoring and admission diagnostics. */
export interface ResourceAvailability {
  readonly resource: string
  readonly capacity: number
  readonly reserved: number
  readonly available: number
}

/**
 * Shared resource coordination port. Implementations may be in-memory, file-backed, or remote.
 * A coordinator must reject stale fencing tokens and must treat the same agent/intent pair idempotently while held.
 */
export interface ResourceCoordinator {
  reserve(request: ResourceReservationRequest): Promise<ResourceReserveResult>
  renew(reservation: ResourceReservation, now: number, leaseMs?: number): Promise<ResourceReservation | undefined>
  /** Optional evaluation time is supplied by an authoritative remote handler when available. */
  release(reservation: ResourceReservation, now?: number): Promise<void>
  /** Optional evaluation time is supplied by an authoritative remote handler when available. */
  commit(reservation: ResourceReservation, now?: number): Promise<void>
  recover(agentId: string, intentId: string, now: number, owner?: ResourceOwnerLease): Promise<ResourceReservation | undefined>
  /** Optional evaluation time is supplied by an authoritative remote handler when available. */
  inspect(now?: number): Promise<readonly ResourceAvailability[]>
}

/** Optional compare-and-swap extension for coordinators shared by multiple hosts. */
export interface CasResourceCoordinator extends ResourceCoordinator {
  readRevision(): Promise<number>
  reserveAtRevision(request: ResourceReservationRequest, expectedRevision: number): Promise<ResourceReserveResult>
}

/** Optional owner-fencing extension for coordinators shared by multiple hosts. */
export interface FencedResourceCoordinator extends ResourceCoordinator {
  acquireOwner(owner: ResourceOwner, now: number, leaseMs?: number): Promise<ResourceOwnerLease>
  renewOwner(owner: ResourceOwnerLease, now: number, leaseMs?: number): Promise<ResourceOwnerLease | undefined>
  releaseOwner(owner: ResourceOwnerLease): Promise<void>
  currentOwner(agentId: string, now: number): Promise<ResourceOwnerLease | undefined>
  /** Transfer a held reservation to the current owner during an explicit host handoff. */
  transfer(agentId: string, intentId: string, owner: ResourceOwnerLease, now: number, leaseMs?: number): Promise<ResourceReservation | undefined>
}
