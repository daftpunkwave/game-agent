/**
 * Responsibilities: Validate commands, enforce visible preconditions, exclusivity and quotas, then record, delay, send and apply receipts.
 * Contracts: A refused command never reaches the transport; a send that throws leaves the intent `in-doubt`, never `failed`.
 * Constraints: No automatic retries. Time, randomness, ids, and waiting come from injected ports.
 */
import type { ActionFeedback, ActionSpec, CommandReceipt, IntentSource, JsonObject, Observation, ResourceCoordinator, ResourceOwnerLease, ResourceReservation, TransportAdapter } from '@game-agent/contracts'
import { validateJson } from '@game-agent/contracts'
import { IntentLedger, type LedgerEntry } from '@game-agent/intent-ledger'
import type { Clock, IdSource, Rng } from '@game-agent/ports'
import type { TraceSink } from '@game-agent/trace'
import type { QuotaCheckpoint, QuotaLimiter } from './quota.ts'
import { compareCodeUnits, deepEqual } from '@game-agent/kit'

/** A command proposed by a behavior tree, a model decision, or an operator. */
export interface ProposedCommand {
  readonly agentId: string
  readonly action: string
  readonly args: JsonObject
  readonly source: IntentSource
}

/** Durable identity for a resource mutation whose response was not observed. */
export interface ResourceRecoveryIntent {
  readonly intentId: string
  readonly agentId: string
  /** Terminal resource mutation that must be replayed after recovery. */
  readonly settlement?: 'commit' | 'release'
}

const BLOCKED = {
  PRECONDITION_UNKNOWN: 'required player-visible state is unavailable',
  PRECONDITION_UNMET: 'visible state does not satisfy the action preconditions',
  ACTION_CONFLICT: 'an unresolved command occupies the exclusive group',
}

const CANCELLED_BEFORE_SEND = 'dispatch was cancelled before the command was sent'
const NOT_AUTHORIZED = 'the current owner cannot dispatch this command'
const REPLAY_BLOCKED = 'a matching recovered or uncertain command is unresolved'

/** Catalog and semantic readiness. Argument and quota checks remain part of dispatch. */
export type ActionAvailability = 'available' | 'UNKNOWN_ACTION' | keyof typeof BLOCKED

/** Why a command was refused before reaching the game. */
export type RefusalCode = Exclude<ActionAvailability, 'available'> | 'INVALID_ARGS' | 'QUOTA_EXHAUSTED'
  | 'CANCELLED' | 'NOT_AUTHORIZED' | 'COST_UNKNOWN' | 'CHECKPOINT_FAILED' | 'RESOURCE_UNAVAILABLE' | 'RESOURCE_COORDINATOR_FAILED'

/** Result of dispatching one command. */
export type DispatchOutcome =
  | { readonly kind: 'dispatched'; readonly entry: LedgerEntry }
  | { readonly kind: 'refused'; readonly code: RefusalCode; readonly detail: string; readonly intentId?: string }
  | { readonly kind: 'in-doubt'; readonly entry: LedgerEntry }

/** Delay range applied before each send. */
export interface JitterPolicy {
  readonly minMs: number
  readonly maxMs: number
}

/** Collaborators of the egress gateway. */
export interface EgressDependencies {
  readonly transport: TransportAdapter
  readonly ledger: IntentLedger
  readonly quota: QuotaLimiter
  readonly clock: Clock
  readonly rng: Rng
  readonly ids: IdSource
  readonly jitter: JitterPolicy
  /** Latest observation after ingress cropping. Never substitute raw state or blackboard values. */
  readonly observation?: () => Observation | undefined
  /** Check the live owner's authority at admission and at the last synchronous send boundary. */
  readonly authorize?: (command: ProposedCommand, intentId?: string) => boolean
  /** Release a pending authorization in the same turn as the quota and ledger reservation. */
  readonly releaseAuthorization?: (agentId: string, intentId: string) => void
  /** Atomically reserve action costs shared by multiple NPC runtimes. */
  readonly resourceCoordinator?: ResourceCoordinator
  /** Optional owner fence carried into resource reservations and game intents. */
  readonly resourceOwner?: ResourceOwnerLease
  /** Persist the write-ahead snapshot. A rejected write prevents delivery. */
  readonly beforeSend?: () => Promise<void>
  /** Wait for the given duration; rejects when the signal aborts. */
  readonly delay: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  readonly trace: TraceSink
}

/** Outbound gateway for one agent or shard. */
export class EgressGateway {
  private catalog = new Map<string, ActionSpec>()
  private readonly reservations = new Map<string, LedgerEntry>()
  private readonly resourceReservations = new Map<string, ResourceReservation>()
  private readonly resourceAgents = new Map<string, string>()
  private readonly resourceSettlements = new Map<string, 'commit' | 'release'>()
  private readonly unresolvedResources = new Set<string>()
  private readonly resourceOperations = new Set<Promise<void>>()
  private readonly deps: EgressDependencies
  private resourceOwner: ResourceOwnerLease | undefined
  private resourceOwnerLost = false

  constructor(deps: EgressDependencies) {
    this.deps = deps
    this.resourceOwner = deps.resourceOwner === undefined ? undefined : structuredClone(deps.resourceOwner)
  }

  /** Replace the set of actions the game currently accepts. */
  setCatalog(actions: readonly ActionSpec[]): void {
    this.catalog = new Map(actions.map((action) => [action.name, action]))
    this.reservations.clear()
    for (const entry of this.deps.ledger.open()) {
      const { action, agentId } = entry.intent
      const group = entry.exclusiveGroup ?? this.catalog.get(action)?.semantics?.exclusiveGroup
      if (group === undefined) continue
      const key = JSON.stringify([agentId, group])
      if (this.reservations.has(key)) throw new Error('Multiple open commands in the same exclusive group')
      this.reservations.set(key, entry)
    }
  }

  /** Read the counters used by this gateway for a host-owned checkpoint. */
  quotaCheckpoint(): QuotaCheckpoint {
    return this.deps.quota.checkpoint()
  }

  /** Restore counters before accepting any commands. */
  restoreQuota(checkpoint: QuotaCheckpoint, agentId?: string): void {
    this.deps.quota.restore(checkpoint, agentId)
  }

  /** Current owner fence used for new reservations and intents. */
  get currentResourceOwner(): ResourceOwnerLease | undefined {
    return this.resourceOwner === undefined ? undefined : structuredClone(this.resourceOwner)
  }

  /** Replace the owner fence after a coordinator renewal. */
  setResourceOwner(owner: ResourceOwnerLease | undefined): void {
    this.resourceOwner = owner === undefined ? undefined : structuredClone(owner)
    this.resourceOwnerLost = false
  }

  /** Reattach durable resource reservations after loading an agent checkpoint. */
  async restoreResources(agentId: string, entries: readonly LedgerEntry[], owner?: ResourceOwnerLease): Promise<void> {
    const coordinator = this.deps.resourceCoordinator
    if (coordinator === undefined) return
    const effectiveOwner = owner ?? this.resourceOwner
    for (const entry of entries) {
      const costs = this.catalog.get(entry.intent.action)?.semantics?.costs
      if (!costs?.length) continue
      this.resourceAgents.set(entry.intent.intentId, agentId)
      let reservation = await coordinator.recover(agentId, entry.intent.intentId, this.deps.clock.now(), effectiveOwner)
      if (reservation === undefined && effectiveOwner !== undefined) {
        const transfer = (coordinator as { transfer?: (agentId: string, intentId: string, owner: ResourceOwnerLease, now: number) => Promise<ResourceReservation | undefined> }).transfer
        if (transfer !== undefined) reservation = await transfer.call(coordinator, agentId, entry.intent.intentId, effectiveOwner, this.deps.clock.now())
      }
      if (reservation === undefined) {
        this.unresolvedResources.add(entry.intent.intentId)
      } else {
        this.resourceReservations.set(entry.intent.intentId, reservation)
        if (!this.resourceSettlements.has(entry.intent.intentId)) this.unresolvedResources.delete(entry.intent.intentId)
      }
    }
  }

  /** Whether a lost resource reservation still fences new dispatches. */
  canDispatchResources(): boolean {
    return this.unresolvedResources.size === 0 && !this.resourceOwnerLost
  }

  /** Capture unknown resource mutations so a process restart can reconcile them. */
  resourceCheckpoint(): readonly ResourceRecoveryIntent[] {
    const intentIds = new Set([...this.resourceAgents.keys(), ...this.resourceReservations.keys(), ...this.unresolvedResources, ...this.resourceSettlements.keys()])
    return [...intentIds].map(intentId => ({ intentId, agentId: this.resourceAgents.get(intentId)!, ...(this.resourceSettlements.has(intentId) ? { settlement: this.resourceSettlements.get(intentId)! } : {}) }))
      .filter((entry): entry is ResourceRecoveryIntent => entry.agentId !== undefined)
  }

  /** Restore unknown resource mutations before the next reconciliation cycle. */
  restoreResourceCheckpoint(entries: readonly ResourceRecoveryIntent[], agentId: string): void {
    for (const entry of entries) {
      if (!entry || entry.agentId !== agentId || typeof entry.intentId !== 'string' || !entry.intentId ||
          (entry.settlement !== undefined && entry.settlement !== 'commit' && entry.settlement !== 'release')) throw new TypeError('Invalid resource recovery checkpoint')
      this.resourceAgents.set(entry.intentId, entry.agentId)
      this.unresolvedResources.add(entry.intentId)
      if (entry.settlement !== undefined) this.resourceSettlements.set(entry.intentId, entry.settlement)
    }
  }

  private async refreshResourceOwner(): Promise<void> {
    const coordinator = this.deps.resourceCoordinator
    if (this.resourceOwner === undefined || coordinator === undefined) return
    const renew = (coordinator as { renewOwner?: (owner: ResourceOwnerLease, now: number) => Promise<ResourceOwnerLease | undefined> }).renewOwner
    if (renew === undefined) return
    const renewed = await renew.call(coordinator, this.resourceOwner, this.deps.clock.now())
    if (renewed === undefined) {
      this.resourceOwnerLost = true
      throw new Error('resource owner lease is stale')
    }
    this.resourceOwner = structuredClone(renewed)
  }

  /** Renew held reservations and retry terminal updates that previously failed. */
  async reconcileResources(): Promise<void> {
    const coordinator = this.deps.resourceCoordinator
    if (coordinator === undefined) return
    const now = this.deps.clock.now()
    for (const [intentId, agentId] of this.resourceAgents) {
      if (!this.unresolvedResources.has(intentId) || this.resourceReservations.has(intentId)) continue
      let recovered: ResourceReservation | undefined
      try {
        recovered = await coordinator.recover(agentId, intentId, now, this.resourceOwner)
      } catch {
        continue
      }
      if (recovered === undefined && this.resourceOwner !== undefined) {
        const transfer = (coordinator as { transfer?: (agentId: string, intentId: string, owner: ResourceOwnerLease, now: number) => Promise<ResourceReservation | undefined> }).transfer
        if (transfer !== undefined) {
          try { recovered = await transfer.call(coordinator, agentId, intentId, this.resourceOwner, now) } catch { /* Keep the intent unresolved for the next reconciliation pass. */ }
        }
      }
      if (recovered !== undefined) {
        this.resourceReservations.set(intentId, recovered)
        const settlement = this.resourceSettlements.get(intentId)
        if (settlement !== undefined) {
          try { await this.finishResource(intentId, settlement) } catch { /* Keep the unresolved reservation visible for the next reconciliation pass. */ }
        } else if (this.deps.ledger.open().some(entry => entry.intent.intentId === intentId)) {
          this.unresolvedResources.delete(intentId)
        } else {
          try { await this.finishResource(intentId, 'release') } catch { /* Keep the unresolved reservation visible for the next reconciliation pass. */ }
        }
        continue
      }
      if (this.resourceSettlements.get(intentId) === 'release') {
        this.unresolvedResources.delete(intentId)
        this.resourceSettlements.delete(intentId)
        this.resourceAgents.delete(intentId)
      }
    }
    for (const [intentId, settlement] of this.resourceSettlements) await this.finishResource(intentId, settlement)
    for (const [intentId, reservation] of this.resourceReservations) {
      if (this.resourceSettlements.has(intentId)) continue
      const renewed = await coordinator.renew(reservation, now)
      if (this.resourceSettlements.has(intentId) || this.resourceReservations.get(intentId) !== reservation) continue
      if (renewed === undefined) {
        this.resourceReservations.delete(intentId)
        this.unresolvedResources.add(intentId)
        this.deps.trace.write({ at: now, agentId: reservation.agentId, category: 'fault', name: 'resource.lease.expired', tags: [], detail: { intentId, resourceReservationId: reservation.reservationId } })
      } else this.resourceReservations.set(intentId, renewed)
    }
  }

  /** Wait for a prior release before another NPC action competes for the same capacity. */
  private async waitForResourceOperations(): Promise<void> {
    while (this.resourceOperations.size > 0) await Promise.all([...this.resourceOperations])
  }

  private queueResourceSettlement(intentId: string, settlement: 'commit' | 'release'): void {
    const operation = this.finishResource(intentId, settlement).catch(() => {})
    let tracked: Promise<void>
    tracked = operation.finally(() => this.resourceOperations.delete(tracked))
    this.resourceOperations.add(tracked)
  }

  /** Apply authoritative action feedback to the corresponding shared reservation. */
  async settleResources(feedback: ActionFeedback): Promise<void> {
    const intentId = feedback.intentId
    if (intentId === undefined || this.deps.resourceCoordinator === undefined) return
    if (feedback.state === 'succeeded') await this.finishResource(intentId, 'commit')
    else if (feedback.state === 'failed' || feedback.state === 'rejected' || feedback.state === 'refused') await this.finishResource(intentId, 'release')
    if (this.deps.beforeSend !== undefined) {
      try { await this.deps.beforeSend() } catch { /* The in-memory settlement is complete and remains observable for a later save. */ }
    }
  }

  private async finishResource(intentId: string, settlement: 'commit' | 'release'): Promise<void> {
    const coordinator = this.deps.resourceCoordinator
    if (coordinator === undefined) return
    const previous = this.resourceSettlements.get(intentId)
    if (previous === settlement && !this.unresolvedResources.has(intentId)) return
    if (previous === 'commit' && settlement === 'release') return
    const reservation = this.resourceReservations.get(intentId)
    this.resourceSettlements.set(intentId, settlement)
    if (reservation === undefined) {
      if (settlement === 'release') {
        this.unresolvedResources.delete(intentId)
        this.resourceSettlements.delete(intentId)
        this.resourceAgents.delete(intentId)
      } else {
        this.unresolvedResources.add(intentId)
        const agentId = this.resourceAgents.get(intentId)
        if (agentId !== undefined) this.deps.trace.write({
          at: this.deps.clock.now(),
          agentId,
          category: 'fault',
          name: 'resource.settlement.missing',
          tags: [],
          detail: { intentId, settlement },
        })
      }
      return
    }
    try {
      await this.refreshResourceOwner()
      if (settlement === 'commit') await coordinator.commit(reservation)
      else await coordinator.release(reservation)
      this.resourceReservations.delete(intentId)
      this.resourceSettlements.delete(intentId)
      this.unresolvedResources.delete(intentId)
      this.resourceAgents.delete(intentId)
    } catch (error) {
      this.unresolvedResources.add(intentId)
      this.deps.trace.write({ at: this.deps.clock.now(), agentId: reservation.agentId, category: 'fault', name: 'resource.settlement.failed', tags: [], detail: { intentId, resourceReservationId: reservation.reservationId, settlement, message: error instanceof Error ? error.message : String(error) } })
      throw error
    }
  }

  /** Actions currently accepted, sorted by name for stable prompt ordering. */
  actions(): ActionSpec[] {
    return [...this.catalog.values()].sort((left, right) => compareCodeUnits(left.name, right.name))
  }

  /** Preview the same semantic checks used by dispatch without spending quota or reserving a group. */
  availability(agentId: string, action: string): ActionAvailability {
    const spec = this.catalog.get(action)
    return spec === undefined ? 'UNKNOWN_ACTION' : this.checkAction(agentId, spec)
  }

  private checkAction(agentId: string, spec: ActionSpec, ownEntry?: LedgerEntry): 'available' | keyof typeof BLOCKED {
    const group = spec.semantics?.exclusiveGroup
    if (group !== undefined) {
      const key = JSON.stringify([agentId, group])
      const holder = this.reservations.get(key)
      if (holder !== undefined && holder !== ownEntry) {
        if (!IntentLedger.isTerminal(holder.state)) return 'ACTION_CONFLICT'
        this.reservations.delete(key)
      }
    }
    const conditions = spec.semantics?.preconditions
    if (conditions === undefined || conditions.length === 0) return 'available'
    const observation = this.deps.observation?.()
    if (observation?.agentId !== agentId) return 'PRECONDITION_UNKNOWN'
    for (const { view, field, op, value } of conditions) {
      const fields = Object.hasOwn(observation.views, view) ? observation.views[view] : undefined
      if (fields === undefined || !Object.hasOwn(fields, field)) return 'PRECONDITION_UNKNOWN'
      const actual = fields[field]
      const satisfied = op === 'eq'
        ? actual === value
        : typeof actual === 'number' && typeof value === 'number'
          && ((op === 'gte' && actual >= value) || (op === 'lte' && actual <= value))
      if (!satisfied) return 'PRECONDITION_UNMET'
    }
    return 'available'
  }

  private replayBlocked(command: ProposedCommand): boolean {
    for (const { intent } of this.deps.ledger.replayGuards()) {
      if (intent.agentId === command.agentId && intent.action === command.action && deepEqual(intent.args, command.args, true)) return true
    }
    return false
  }

  /** Notify the owner synchronously when the intent crosses the boundary into transport delivery. */
  async dispatch(
    command: ProposedCommand,
    signal?: AbortSignal,
    onReceipt?: (entry: LedgerEntry) => void,
    lifecycle?: { readonly onSending: () => void },
  ): Promise<DispatchOutcome> {
    if (signal?.aborted) return this.refuse(command, 'CANCELLED', CANCELLED_BEFORE_SEND)
    if (this.deps.authorize && !this.deps.authorize(command)) return this.refuse(command, 'NOT_AUTHORIZED', NOT_AUTHORIZED)
    const spec = this.catalog.get(command.action)
    if (spec === undefined) return this.refuse(command, 'UNKNOWN_ACTION', `action ${command.action} is not offered by the game`)
    const violations = validateJson(spec.parameters, command.args)
    if (violations.length > 0) {
      return this.refuse(command, 'INVALID_ARGS', violations.map((item) => `${item.path} ${item.message}`).join('; '))
    }
    const availability = this.checkAction(command.agentId, spec)
    if (availability !== 'available') return this.refuse(command, availability, BLOCKED[availability])
    if (this.replayBlocked(command)) return this.refuse(command, 'ACTION_CONFLICT', REPLAY_BLOCKED)
    if (!this.canDispatchResources()) return this.refuse(command, 'RESOURCE_COORDINATOR_FAILED', 'an earlier resource reservation is unresolved')
    if (this.deps.resourceCoordinator !== undefined) {
      try {
        await this.refreshResourceOwner()
        await this.waitForResourceOperations()
      } catch (error) {
        return this.refuse(command, 'RESOURCE_COORDINATOR_FAILED', `resource settlement failed: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
    const amount = this.deps.quota.charge(spec)
    if (amount === undefined) return this.refuse(command, 'COST_UNKNOWN', 'the action has no reliable cost declaration')
    const quota = this.deps.quota.reserve(command.agentId, command.action, amount)
    if (!quota.allowed) {
      const period = quota.scope === 'total-spending' ? 'in total' : 'today'
      return this.refuse(command, 'QUOTA_EXHAUSTED', `${quota.scope} quota ${quota.used}/${quota.limit} used ${period}`)
    }

    const intentId = this.deps.ledger.scopedId(this.deps.ids.next('intent'))
    const costs = spec.semantics?.costs ?? []
    if (costs.length && this.deps.resourceCoordinator !== undefined) {
      this.resourceAgents.set(intentId, command.agentId)
      this.unresolvedResources.add(intentId)
      if (this.deps.beforeSend !== undefined) {
        try { await this.deps.beforeSend() } catch {
          this.resourceAgents.delete(intentId)
          this.unresolvedResources.delete(intentId)
          quota.release()
          return this.refuse(command, 'CHECKPOINT_FAILED', 'write-ahead checkpoint failed', intentId)
        }
      }
      let result
      try {
        result = await this.deps.resourceCoordinator.reserve({ agentId: command.agentId, intentId, costs, now: this.deps.clock.now(), ...(this.resourceOwner === undefined ? {} : { owner: this.resourceOwner }) })
      } catch (error) {
        quota.release()
        this.unresolvedResources.add(intentId)
        try {
          if (this.deps.beforeSend !== undefined) await this.deps.beforeSend()
        } catch {
          // The in-memory uncertainty remains even when the recovery image cannot be written.
        }
        try {
          const recovered = await this.deps.resourceCoordinator.recover(command.agentId, intentId, this.deps.clock.now(), this.resourceOwner)
          if (recovered !== undefined) {
            this.resourceReservations.set(intentId, recovered)
            await this.finishResource(intentId, 'release')
          }
        } catch {
          // Keep the reservation unknown when recovery or release also fails.
        }
        return this.refuse(command, 'RESOURCE_COORDINATOR_FAILED', `resource coordinator failed: ${error instanceof Error ? error.message : String(error)}`)
      }
      if (!result.granted) {
        quota.release()
        return this.refuse(command, 'RESOURCE_UNAVAILABLE', result.resource === undefined ? 'shared resource capacity is unavailable' : `shared resource ${result.resource} is unavailable`)
      }
      this.resourceReservations.set(intentId, result.reservation)
    }

    let entry: LedgerEntry
    try {
      entry = this.deps.ledger.record({
        intentId,
        agentId: command.agentId,
        action: command.action,
        args: command.args,
        source: command.source,
        issuedAt: this.deps.clock.now(),
        idempotencyKey: `${command.agentId}:${intentId}`,
        ...(this.resourceOwner === undefined ? {} : { dispatchFence: this.resourceOwner }),
      }, spec.semantics?.exclusiveGroup)
    } catch (error) {
      quota.release()
      if (this.resourceReservations.has(intentId)) await this.finishResource(intentId, 'release')
      throw error
    }
    if (this.resourceReservations.has(intentId)) this.unresolvedResources.delete(intentId)

    // Reserve before the first await. The ledger entry reflects later settlement and reconciliation.
    const group = spec.semantics?.exclusiveGroup
    const key = group === undefined ? undefined : JSON.stringify([command.agentId, group])
    if (key !== undefined) this.reservations.set(key, entry)
    const release = (reason: string) => {
      if (entry.state !== 'recorded') return
      this.deps.ledger.cancelUnsent(intentId, reason)
      if (key !== undefined) this.reservations.delete(key)
      quota.release()
      this.deps.releaseAuthorization?.(command.agentId, intentId)
      this.queueResourceSettlement(intentId, 'release')
    }
    // A replacement may start in the same tick, before the delayed promise resumes.
    const interrupted = signal === undefined ? undefined : Promise.withResolvers<void>()
    const onAbort = () => {
      release('cancelled before send')
      interrupted?.resolve()
    }
    const { minMs, maxMs } = this.deps.jitter
    signal?.addEventListener('abort', onAbort, { once: true })
    const stop = (code: RefusalCode, reason: string) => {
      release(reason)
      return this.refuse(command, code, reason, intentId)
    }
    const recheck = () => {
      if (signal?.aborted) return stop('CANCELLED', CANCELLED_BEFORE_SEND)
      const readiness = this.checkAction(command.agentId, spec, entry)
      if (readiness !== 'available') return stop(readiness, BLOCKED[readiness])
      if (this.replayBlocked(command)) return stop('ACTION_CONFLICT', REPLAY_BLOCKED)
      if (this.deps.authorize && !this.deps.authorize(command, intentId)) return stop('NOT_AUTHORIZED', NOT_AUTHORIZED)
      if (signal?.aborted) return stop('CANCELLED', CANCELLED_BEFORE_SEND)
      return undefined
    }
    try {
      try {
        signal?.throwIfAborted()
        const wait = this.deps.delay(minMs + this.deps.rng.next() * Math.max(0, maxMs - minMs), signal)
        await (interrupted === undefined ? wait : Promise.race([wait, interrupted.promise]))
      } catch {
        return stop('CANCELLED', CANCELLED_BEFORE_SEND)
      }
      const blocked = recheck()
      if (blocked !== undefined) return blocked
      quota.includeInCheckpoint()
      if (this.deps.beforeSend) {
        this.deps.ledger.prepareSend(intentId)
        try {
          const write = this.deps.beforeSend()
          await (interrupted === undefined ? write : Promise.race([write, interrupted.promise]))
        } catch {
          return stop('CHECKPOINT_FAILED', 'write-ahead checkpoint failed')
        }
        const revoked = recheck()
        if (revoked !== undefined) return revoked
      }
      this.deps.ledger.markSent(intentId)
    } finally {
      signal?.removeEventListener('abort', onAbort)
      release('dispatch interrupted before send')
    }
    lifecycle?.onSending()
    let receipt: CommandReceipt
    try {
      receipt = await this.deps.transport.send(entry.intent, signal)
    } catch (error) {
      this.deps.ledger.markInDoubt(intentId, error instanceof Error ? error.message : String(error))
      this.traceIntent(entry, spec, 'intent.in-doubt')
      return { kind: 'in-doubt', entry }
    }
    const state = this.deps.ledger.applyReceipt(intentId, receipt).state
    if (state === 'succeeded' || state === 'failed' || state === 'rejected') await this.finishResource(intentId, state === 'succeeded' ? 'commit' : 'release')
    if (state === 'in-doubt') {
      this.traceIntent(entry, spec, 'intent.in-doubt')
      return { kind: 'in-doubt', entry }
    }
    // Bind the receipt before yielding. A push can mutate the same ledger entry in the next microtask.
    onReceipt?.(entry)
    this.traceIntent(entry, spec, `intent.${receipt.kind}`)
    return { kind: 'dispatched', entry }
  }

  private refuse(command: ProposedCommand, code: RefusalCode, detail: string, intentId?: string): DispatchOutcome {
    const link = intentId === undefined ? {} : { intentId }
    this.deps.trace.write({
      at: this.deps.clock.now(),
      agentId: command.agentId,
      category: 'intent',
      name: 'intent.refused',
      tags: this.catalog.get(command.action)?.tags ?? [],
      detail: { action: command.action, source: command.source, code, detail, ...link },
    })
    return { kind: 'refused', code, detail, ...link }
  }

  private traceIntent(entry: LedgerEntry, spec: ActionSpec, name: string): void {
    const costs = spec.semantics?.costs ?? (spec.consumesResources ? undefined : [])
    this.deps.trace.write({
      at: this.deps.clock.now(),
      agentId: entry.intent.agentId,
      category: 'intent',
      name,
      tags: spec.tags ?? [],
      detail: {
        intentId: entry.intent.intentId,
        action: entry.intent.action,
        source: entry.intent.source,
        state: entry.state,
        ...(costs === undefined ? {} : { costs: costs.map(({ resource, amount }) => ({ resource, amount })) }),
        ...(entry.correlationId === undefined ? {} : { correlationId: entry.correlationId }),
      },
    })
  }
}
