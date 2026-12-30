/**
 * Responsibilities: Provide a generic file-backed coordinator for shared action resources used by many NPC runtimes.
 * Contracts: Every mutation is a locked read-modify-write. Reservations are fenced by a monotonically increasing token and expire when they are not renewed.
 * Constraints: Resource names and quantities are opaque game metadata. The adapter does not know what an action means or how a game settles it.
 */
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { withFileLock, writeFileAtomic } from '@game-agent/atomic-write'
import type { CasResourceCoordinator, FencedResourceCoordinator, ResourceAvailability, ResourceCost, ResourceOwner, ResourceOwnerLease, ResourceReservation, ResourceReservationRequest, ResourceReserveResult } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { Clock, IdSource } from '@game-agent/ports'
import { systemIds } from '@game-agent/ports'

/** Format of a durable resource coordination document. */
export const RESOURCE_COORDINATOR_FORMAT = 'game-agent.resources/v1'

type ClaimState = 'held' | 'committed' | 'released' | 'expired'
interface ResourceClaim extends Omit<ResourceReservation, 'leaseUntil' | 'owner' | 'fencingToken'> {
  fencingToken: number
  owner?: ResourceOwnerLease
  leaseUntil: number
  state: ClaimState
  readonly createdAt: number
  updatedAt: number
}
export interface ResourceCoordinatorDocument {
  readonly format: typeof RESOURCE_COORDINATOR_FORMAT
  capacities: Record<string, number>
  claims: ResourceClaim[]
  owners: Record<string, ResourceOwnerLease>
  ownerEpochs: Record<string, number>
  nextFencingToken: number
  /** Monotonic document revision used by the optional admission CAS extension. */
  revision: number
}

/** Create an empty durable resource document. */
export function emptyResourceCoordinator(capacities: Readonly<Record<string, number>> = {}): ResourceCoordinatorDocument {
  return { format: RESOURCE_COORDINATOR_FORMAT, capacities: { ...capacities }, claims: [], owners: {}, ownerEpochs: {}, nextFencingToken: 1, revision: 0 }
}

function invalid(path: string): GameAgentError {
  return new GameAgentError(`${path} is not a ${RESOURCE_COORDINATOR_FORMAT} document`, 'INVALID_RESOURCE_FILE')
}

function finiteNonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

function normalizeCosts(costs: readonly ResourceCost[]): ResourceCost[] | undefined {
  if (!Array.isArray(costs)) return undefined
  const merged = new Map<string, number>()
  for (const item of costs) {
    if (!item || typeof item.resource !== 'string' || !item.resource.trim() || !finiteNonnegative(item.amount) || item.amount === 0) return undefined
    merged.set(item.resource, (merged.get(item.resource) ?? 0) + item.amount)
  }
  return [...merged].sort(([left], [right]) => left.localeCompare(right)).map(([resource, amount]) => ({ resource, amount }))
}

function validOwner(owner: ResourceOwner): boolean {
  return !!owner && typeof owner.agentId === 'string' && !!owner.agentId.trim() && typeof owner.ownerId === 'string' && !!owner.ownerId.trim() &&
    Number.isSafeInteger(owner.epoch) && owner.epoch >= 0 && (owner.instanceId === undefined || (typeof owner.instanceId === 'string' && !!owner.instanceId.trim()))
}

function validOwnerLease(owner: ResourceOwnerLease): boolean {
  return validOwner(owner) && Number.isSafeInteger(owner.fencingToken) && owner.fencingToken >= 1 && Number.isFinite(owner.leaseUntil)
}

function validReservation(value: unknown): value is ResourceReservation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const reservation = value as Partial<ResourceReservation>
  return typeof reservation.reservationId === 'string' && !!reservation.reservationId.trim() &&
    typeof reservation.agentId === 'string' && !!reservation.agentId.trim() &&
    typeof reservation.intentId === 'string' && !!reservation.intentId.trim() &&
    typeof reservation.fencingToken === 'number' && Number.isSafeInteger(reservation.fencingToken) && reservation.fencingToken >= 1 &&
    Number.isFinite(reservation.leaseUntil) && normalizeCosts(reservation.costs ?? []) !== undefined &&
    (reservation.owner === undefined || validOwnerLease(reservation.owner))
}

function ownerMatches(current: ResourceOwnerLease | undefined, expected: ResourceOwnerLease): boolean {
  return current !== undefined && current.agentId === expected.agentId && current.ownerId === expected.ownerId && current.epoch === expected.epoch &&
    (current.instanceId ?? '') === (expected.instanceId ?? '') && current.fencingToken === expected.fencingToken
}

function costsMatch(left: readonly ResourceCost[], right: readonly ResourceCost[]): boolean {
  const normalizedLeft = normalizeCosts(left)
  const normalizedRight = normalizeCosts(right)
  return normalizedLeft !== undefined && normalizedRight !== undefined && JSON.stringify(normalizedLeft) === JSON.stringify(normalizedRight)
}

function validateDocument(value: unknown): ResourceCoordinatorDocument {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('resource file')
  const document = value as Partial<ResourceCoordinatorDocument>
  const nextFencingToken = document.nextFencingToken
  if (document.format !== RESOURCE_COORDINATOR_FORMAT || !document.capacities || Array.isArray(document.capacities) || !Array.isArray(document.claims) ||
      typeof nextFencingToken !== 'number' || !Number.isSafeInteger(nextFencingToken) || nextFencingToken < 1) throw invalid('resource file')
  const owners = document.owners ?? {}
  if (!owners || typeof owners !== 'object' || Array.isArray(owners)) throw invalid('resource owners')
  const ownerEpochs = document.ownerEpochs ?? {}
  if (!ownerEpochs || typeof ownerEpochs !== 'object' || Array.isArray(ownerEpochs)) throw invalid('resource owner epochs')
  for (const [resource, capacity] of Object.entries(document.capacities)) if (!resource.trim() || !finiteNonnegative(capacity)) throw invalid('resource capacity')
  for (const [agentId, owner] of Object.entries(owners)) {
    if (!agentId.trim() || !owner || owner.agentId !== agentId || typeof owner.ownerId !== 'string' || !owner.ownerId.trim() ||
        (owner.instanceId !== undefined && (typeof owner.instanceId !== 'string' || !owner.instanceId.trim())) || !Number.isSafeInteger(owner.epoch) || owner.epoch < 0 ||
        !Number.isSafeInteger(owner.fencingToken) || owner.fencingToken < 1 || !Number.isFinite(owner.leaseUntil)) throw invalid('resource owner')
  }
  for (const [agentId, epoch] of Object.entries(ownerEpochs)) if (!agentId.trim() || !Number.isSafeInteger(epoch) || epoch < 0) throw invalid('resource owner epoch')
  const revision = document.revision ?? 0
  if (!Number.isSafeInteger(revision) || revision < 0) throw invalid('resource revision')
  for (const claim of document.claims) {
    if (!claim || typeof claim !== 'object' || !['held', 'committed', 'released', 'expired'].includes(claim.state) ||
        typeof claim.reservationId !== 'string' || typeof claim.agentId !== 'string' || typeof claim.intentId !== 'string' ||
        !Number.isSafeInteger(claim.fencingToken) || claim.fencingToken < 1 || !Number.isFinite(claim.leaseUntil) ||
        !Number.isFinite(claim.createdAt) || !Number.isFinite(claim.updatedAt) || normalizeCosts(claim.costs) === undefined ||
        (claim.owner !== undefined && (!claim.owner || typeof claim.owner.ownerId !== 'string' || !claim.owner.ownerId.trim() || claim.owner.agentId !== claim.agentId ||
          !Number.isSafeInteger(claim.owner.epoch) || claim.owner.epoch < 0 || !Number.isSafeInteger(claim.owner.fencingToken) || claim.owner.fencingToken < 1 || !Number.isFinite(claim.owner.leaseUntil)))) throw invalid('resource claim')
  }
  return { ...structuredClone(document), owners: structuredClone(owners), ownerEpochs: structuredClone(ownerEpochs), nextFencingToken, revision } as ResourceCoordinatorDocument
}

/** Load a resource document, creating an empty document when the path is absent. */
export async function loadResourceCoordinator(path: string): Promise<ResourceCoordinatorDocument> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyResourceCoordinator()
    throw error
  }
  try {
    return validateDocument(JSON.parse(text))
  } catch (error) {
    if (error instanceof GameAgentError) throw error
    throw invalid('resource file')
  }
}

/** Save a resource document through the same owner-only atomic write used by fleet state. */
export async function saveResourceCoordinator(path: string, document: ResourceCoordinatorDocument): Promise<void> {
  validateDocument(document)
  await writeFileAtomic(path, `${JSON.stringify(document, null, 2)}\n`, { mode: 0o600, dirMode: 0o700 })
}

export interface FileResourceCoordinatorOptions {
  readonly capacities?: Readonly<Record<string, number>>
  readonly leaseMs?: number
  readonly waitMs?: number
  readonly ids?: IdSource
}

/** Cross-process resource coordinator backed by one atomically replaced JSON document. */
export class FileResourceCoordinator implements FencedResourceCoordinator, CasResourceCoordinator {
  private readonly leaseMs: number
  private readonly waitMs: number
  private readonly ids: IdSource
  private readonly initialCapacities: Readonly<Record<string, number>>

  constructor(private readonly path: string, private readonly clock: Clock, options: FileResourceCoordinatorOptions = {}) {
    this.leaseMs = options.leaseMs ?? 60_000
    this.waitMs = options.waitMs ?? 2_000
    this.ids = options.ids ?? systemIds
    this.initialCapacities = { ...(options.capacities ?? {}) }
    if (!Number.isFinite(this.leaseMs) || this.leaseMs <= 0) throw new RangeError('leaseMs must be positive')
    if (!Number.isFinite(this.waitMs) || this.waitMs < 0) throw new RangeError('waitMs must be non-negative')
    for (const [resource, capacity] of Object.entries(this.initialCapacities)) if (!resource.trim() || !finiteNonnegative(capacity)) throw new RangeError('capacities must contain finite non-negative values')
  }

  async define(resource: string, capacity: number): Promise<void> {
    if (!resource.trim() || !finiteNonnegative(capacity)) throw new GameAgentError('Invalid resource capacity', 'INVALID_RESOURCE_CAPACITY')
    await this.transact(document => {
      const now = this.clock.now()
      const used = document.claims.filter(claim => claim.state === 'committed' || (claim.state === 'held' && claim.leaseUntil > now)).reduce((sum, claim) => sum + (claim.costs.find(item => item.resource === resource)?.amount ?? 0), 0)
      if (capacity < used) throw new GameAgentError(`Capacity for ${resource} is below its current usage`, 'RESOURCE_CAPACITY_CONFLICT')
      document.capacities[resource] = capacity
    })
  }

  async acquireOwner(owner: ResourceOwner, now: number, leaseMs = this.leaseMs): Promise<ResourceOwnerLease> {
    if (!validOwner(owner) || !Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0) throw new GameAgentError('Invalid resource owner lease', 'RESOURCE_OWNER_INVALID')
    return this.transact(document => {
      const current = document.owners[owner.agentId]
      if (current !== undefined && current.ownerId === owner.ownerId && current.epoch === owner.epoch && (current.instanceId ?? '') === (owner.instanceId ?? '') && current.leaseUntil > now) {
        const renewed = { ...current, leaseUntil: now + leaseMs }
        document.owners[owner.agentId] = renewed
        return renewed
      }
      const maxEpoch = document.ownerEpochs[owner.agentId] ?? current?.epoch ?? -1
      let epoch = owner.epoch
      if (epoch <= maxEpoch) {
        if (current !== undefined && current.leaseUntil > now) throw new GameAgentError('Resource owner epoch is stale', 'RESOURCE_OWNER_STALE')
        if (maxEpoch >= Number.MAX_SAFE_INTEGER) throw new GameAgentError('Resource owner epoch is stale', 'RESOURCE_OWNER_STALE')
        epoch = maxEpoch + 1
      }
      const lease: ResourceOwnerLease = { ...owner, epoch, fencingToken: document.nextFencingToken, leaseUntil: now + leaseMs }
      document.nextFencingToken += 1
      document.owners[owner.agentId] = lease
      document.ownerEpochs[owner.agentId] = epoch
      return lease
    })
  }

  async renewOwner(owner: ResourceOwnerLease, now: number, leaseMs = this.leaseMs): Promise<ResourceOwnerLease | undefined> {
    if (!validOwnerLease(owner) || !Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0) return undefined
    return this.transact(document => {
      const current = document.owners[owner.agentId]
      if (!ownerMatches(current, owner) || current!.leaseUntil <= now) {
        if (ownerMatches(current, owner)) delete document.owners[owner.agentId]
        return undefined
      }
      const renewed = { ...current!, leaseUntil: now + leaseMs }
      document.owners[owner.agentId] = renewed
      return renewed
    })
  }

  async releaseOwner(owner: ResourceOwnerLease): Promise<void> {
    await this.transact(document => {
      const current = document.owners[owner.agentId]
      if (!ownerMatches(current, owner)) throw new GameAgentError('Resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      delete document.owners[owner.agentId]
    })
  }

  async currentOwner(agentId: string, now: number): Promise<ResourceOwnerLease | undefined> {
    return this.transact(document => {
      const owner = document.owners[agentId]
      if (owner === undefined || owner.leaseUntil <= now) {
        if (owner !== undefined) delete document.owners[agentId]
        return undefined
      }
      return structuredClone(owner)
    })
  }

  async transfer(agentId: string, intentId: string, owner: ResourceOwnerLease, now: number, leaseMs = this.leaseMs): Promise<ResourceReservation | undefined> {
    if (!validOwnerLease(owner) || !Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0) return undefined
    return this.transact(document => {
      if (!ownerMatches(document.owners[agentId], owner) || document.owners[agentId]!.leaseUntil <= now) return undefined
      const claim = [...document.claims].reverse().find(item => item.agentId === agentId && item.intentId === intentId)
      if (claim === undefined || claim.state !== 'held' || claim.leaseUntil <= now) {
        if (claim?.state === 'held') claim.state = 'expired'
        return undefined
      }
      if (claim.owner !== undefined && ownerMatches(claim.owner, owner)) return this.publicClaim(claim)
      claim.owner = structuredClone(owner)
      claim.fencingToken = document.nextFencingToken
      claim.leaseUntil = Math.min(owner.leaseUntil, now + leaseMs)
      claim.updatedAt = now
      document.nextFencingToken += 1
      return this.publicClaim(claim)
    })
  }

  async readRevision(): Promise<number> {
    return this.transact(document => document.revision, false)
  }

  async reserveAtRevision(request: ResourceReservationRequest, expectedRevision: number): Promise<ResourceReserveResult> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return { granted: false, reason: 'invalid' }
    return this.reserveInternal(request, expectedRevision)
  }

  async reserve(request: ResourceReservationRequest): Promise<ResourceReserveResult> {
    return this.reserveInternal(request)
  }

  private async reserveInternal(request: ResourceReservationRequest, expectedRevision?: number): Promise<ResourceReserveResult> {
    const costs = normalizeCosts(request.costs)
    const leaseMs = request.leaseMs ?? this.leaseMs
    if (!costs || typeof request.agentId !== 'string' || !request.agentId.trim() || typeof request.intentId !== 'string' || !request.intentId.trim() || !Number.isFinite(request.now) || !Number.isFinite(leaseMs) || leaseMs <= 0) return { granted: false, reason: 'invalid' }
    return this.transact(document => {
      if (expectedRevision !== undefined && document.revision !== expectedRevision) throw new GameAgentError('Resource coordinator revision is stale', 'RESOURCE_CAS_CONFLICT')
      for (const claim of document.claims) if (claim.state === 'held' && claim.leaseUntil <= request.now) claim.state = 'expired'
      let currentOwner = document.owners[request.agentId]
      if (currentOwner !== undefined && currentOwner.leaseUntil <= request.now) {
        delete document.owners[request.agentId]
        currentOwner = undefined
      }
      if (request.owner !== undefined && (!ownerMatches(currentOwner, request.owner) || currentOwner!.leaseUntil <= request.now)) throw new GameAgentError('Resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      if (request.owner === undefined && currentOwner !== undefined) throw new GameAgentError('Resource owner lease is required', 'RESOURCE_OWNER_STALE')
      const existing = [...document.claims].reverse().find(claim => claim.agentId === request.agentId && claim.intentId === request.intentId)
      if (existing?.state === 'held' && existing.leaseUntil > request.now) {
        const sameOwner = existing.owner === undefined ? request.owner === undefined : request.owner !== undefined && ownerMatches(existing.owner, request.owner)
        if (!sameOwner) throw new GameAgentError('Resource owner lease is stale', 'RESOURCE_OWNER_STALE')
        if (!costsMatch(existing.costs, costs)) return { granted: false, reason: 'invalid' }
        return { granted: true, reservation: this.publicClaim(existing) }
      }
      if (existing && (existing.state === 'committed' || existing.state === 'released')) return { granted: false, reason: 'invalid' }
      for (const cost of costs) {
        const capacity = document.capacities[cost.resource]
        if (capacity === undefined || !finiteNonnegative(capacity)) return { granted: false, reason: 'unavailable', resource: cost.resource }
        const used = document.claims.filter(claim => claim.state === 'held' || claim.state === 'committed').reduce((sum, claim) => sum + (claim.costs.find(item => item.resource === cost.resource)?.amount ?? 0), 0)
        if (used + cost.amount > capacity) return { granted: false, reason: 'unavailable', resource: cost.resource }
      }
      const now = request.now
      const claim: ResourceClaim = {
        reservationId: this.ids.next('resource'), agentId: request.agentId, intentId: request.intentId, costs,
        fencingToken: document.nextFencingToken, leaseUntil: now + leaseMs, state: 'held', createdAt: now, updatedAt: now,
        ...(request.owner === undefined ? {} : { owner: structuredClone(request.owner) }),
      }
      document.nextFencingToken += 1
      document.claims.push(claim)
      return { granted: true, reservation: this.publicClaim(claim) }
    })
  }

  async renew(reservation: ResourceReservation, now: number, leaseMs = this.leaseMs): Promise<ResourceReservation | undefined> {
    if (!validReservation(reservation) || !Number.isFinite(now) || !Number.isFinite(leaseMs) || leaseMs <= 0) return undefined
    return this.transact(document => {
      const claim = this.findClaim(document, reservation)
      if (!claim || claim.state !== 'held' || claim.leaseUntil <= now) {
        if (claim?.state === 'held') claim.state = 'expired'
        return undefined
      }
      if (!this.claimOwnerIsCurrent(document, claim, now)) return undefined
      claim.leaseUntil = now + leaseMs
      claim.updatedAt = now
      return this.publicClaim(claim)
    })
  }

  async release(reservation: ResourceReservation, now = this.clock.now()): Promise<void> {
    if (!validReservation(reservation)) throw new GameAgentError('Invalid resource reservation', 'INVALID_RESOURCE_RESERVATION')
    if (!Number.isFinite(now)) throw new GameAgentError('Invalid resource time', 'INVALID_RESOURCE_TIME')
    await this.transact(document => {
      const claim = this.findClaim(document, reservation)
      if (!claim) throw new GameAgentError('Unknown resource reservation', 'RESOURCE_STALE')
      if (claim.state === 'released' || claim.state === 'expired') return
      if (!this.claimOwnerIsCurrent(document, claim, now)) throw new GameAgentError('Resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      if (claim.state !== 'held') throw new GameAgentError('Resource reservation is already committed', 'RESOURCE_STALE')
      claim.state = 'released'
      claim.updatedAt = now
    })
  }

  async commit(reservation: ResourceReservation, now = this.clock.now()): Promise<void> {
    if (!validReservation(reservation)) throw new GameAgentError('Invalid resource reservation', 'INVALID_RESOURCE_RESERVATION')
    if (!Number.isFinite(now)) throw new GameAgentError('Invalid resource time', 'INVALID_RESOURCE_TIME')
    await this.transact(document => {
      const claim = this.findClaim(document, reservation)
      if (!claim) throw new GameAgentError('Unknown resource reservation', 'RESOURCE_STALE')
      if (claim.state === 'committed') return
      if (claim.state !== 'held' || claim.leaseUntil <= now) {
        if (claim.state === 'held') claim.state = 'expired'
        throw new GameAgentError('Resource reservation has expired', 'RESOURCE_STALE')
      }
      if (!this.claimOwnerIsCurrent(document, claim, now)) throw new GameAgentError('Resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      claim.state = 'committed'
      claim.updatedAt = now
    })
  }

  async recover(agentId: string, intentId: string, now: number, owner?: ResourceOwnerLease): Promise<ResourceReservation | undefined> {
    return this.transact(document => {
      const claim = [...document.claims].reverse().find(item => item.agentId === agentId && item.intentId === intentId)
      if (!claim || claim.state !== 'held' || claim.leaseUntil <= now) {
        if (claim?.state === 'held') claim.state = 'expired'
        return undefined
      }
      const currentOwner = document.owners[agentId]
      if (currentOwner !== undefined && currentOwner.leaseUntil <= now) {
        delete document.owners[agentId]
      }
      if (claim.owner !== undefined && (owner === undefined || !ownerMatches(claim.owner, owner) || !ownerMatches(document.owners[agentId], owner))) return undefined
      if (claim.owner === undefined && document.owners[agentId] !== undefined) return undefined
      return this.publicClaim(claim)
    })
  }

  async inspect(now = this.clock.now()): Promise<readonly ResourceAvailability[]> {
    if (!Number.isFinite(now)) throw new GameAgentError('Invalid resource time', 'INVALID_RESOURCE_TIME')
    const document = await this.transact(current => structuredClone(current), false)
    const rows: ResourceAvailability[] = []
    for (const [resource, capacity] of Object.entries(document.capacities).sort(([left], [right]) => left.localeCompare(right))) {
      const reserved = document.claims.filter(claim => claim.state === 'committed' || (claim.state === 'held' && claim.leaseUntil > now)).reduce((sum, claim) => sum + (claim.costs.find(item => item.resource === resource)?.amount ?? 0), 0)
      rows.push({ resource, capacity, reserved, available: Math.max(0, capacity - reserved) })
    }
    return rows
  }

  private findClaim(document: ResourceCoordinatorDocument, reservation: ResourceReservation): ResourceClaim | undefined {
    return document.claims.find(claim => claim.reservationId === reservation.reservationId && claim.fencingToken === reservation.fencingToken && claim.agentId === reservation.agentId && claim.intentId === reservation.intentId)
  }

  private claimOwnerIsCurrent(document: ResourceCoordinatorDocument, claim: ResourceClaim, now: number): boolean {
    return claim.owner === undefined
      ? document.owners[claim.agentId] === undefined
      : ownerMatches(document.owners[claim.agentId], claim.owner) && document.owners[claim.agentId]!.leaseUntil > now
  }

  private publicClaim(claim: ResourceClaim): ResourceReservation {
    return { reservationId: claim.reservationId, agentId: claim.agentId, intentId: claim.intentId, costs: structuredClone(claim.costs), fencingToken: claim.fencingToken, leaseUntil: claim.leaseUntil, ...(claim.owner === undefined ? {} : { owner: structuredClone(claim.owner) }) }
  }

  private async transact<T>(operation: (document: ResourceCoordinatorDocument) => T, write = true): Promise<T> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 })
    return withFileLock(this.path, async () => {
      const document = await loadResourceCoordinator(this.path)
      document.owners ??= {}
      document.ownerEpochs ??= {}
      for (const [resource, capacity] of Object.entries(this.initialCapacities)) {
        const existing = document.capacities[resource]
        if (existing === undefined) document.capacities[resource] = capacity
        else if (existing !== capacity && document.claims.some(claim => claim.state === 'held' || claim.state === 'committed')) {
          throw new GameAgentError(`Capacity for ${resource} conflicts with active claims`, 'RESOURCE_CAPACITY_CONFLICT')
        }
      }
      const result = operation(document)
      if (write) {
        if (document.revision >= Number.MAX_SAFE_INTEGER) throw new GameAgentError('Resource coordinator revision is exhausted', 'RESOURCE_CAS_CONFLICT')
        document.revision += 1
        await saveResourceCoordinator(this.path, document)
      }
      return result
    }, { waitMs: this.waitMs, crossHost: true })
  }
}
