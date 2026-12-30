/**
 * Responsibilities: Provide the `gameAgents` kernel service that starts, schedules, lists, and stops agent runtimes inside one process (one shard).
 * Contracts: Each agent gets its own scheduler; faults are traced per agent; unloading the plugin stops every agent it started.
 * Constraints: Composition only; transports, models, and policies are supplied by the caller in `AgentRuntimeOptions`.
 */
import { Context, Service } from '@game-agent/kernel'
import { randomUUID } from 'node:crypto'
import { AgentRuntime, DecisionBudget, InMemoryCheckpointStore, type AgentRuntimeOptions, type AgentStatus, type DecisionLimits } from '@game-agent/agent-runtime'
import { ProposalHost } from '@game-agent/agent-loop/proposals'
import type { ActionSpec, CommandReceipt, FencedResourceCoordinator, GameIntent, JsonObject, ResourceCoordinator, ResourceOwnerLease, ResourceReservation, TakeoverCommandRecord, TakeoverCommandStore, TransportAdapter } from '@game-agent/contracts'
import { validateJson } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import { systemGenerationSource, type Clock, type IdSource, type MonotonicGenerationSource } from '@game-agent/ports'
import { AgentScheduler, type TimerPort } from './scheduler.ts'

declare module '@game-agent/kernel' {
  interface Context {
    gameAgents: GameAgentHost
  }
}

/** Configuration of the host service. */
export interface GameAgentHostConfig {
  readonly clock: Clock
  readonly timers?: TimerPort
  readonly heartbeatMs?: number
  readonly initialBackoffMs?: number
  readonly maxBackoffMs?: number
  /** Maximum time an external command may wait for a transport receipt. */
  readonly takeoverSendTimeoutMs?: number
  /** Stable process identity used by owner-fenced resource coordinators. */
  readonly ownerId?: string
  /** Monotonic generation source used when a stable owner id is reused after restart. */
  readonly processGeneration?: MonotonicGenerationSource
}

interface HostedAgent {
  readonly runtime: AgentRuntime
  readonly scheduler: AgentScheduler
}

interface TakeoverChannel {
  readonly transport: TransportAdapter
  readonly store?: TakeoverCommandStore
  readonly records: Map<string, TakeoverCommandRecord>
  readonly actions: ReadonlyMap<string, ActionSpec>
  readonly agentId: string
  readonly account: string
  readonly leaseId: string
  readonly ids: IdSource
  resourceOwner?: ResourceOwnerLease
  readonly resourceCoordinator?: ResourceCoordinator
  readonly unsubscribe: () => void
  readonly operations: Set<Promise<void>>
  readonly receiptOperations: Map<string, Promise<void>>
  writes: Promise<void>
  renewalTimer?: unknown
}

/** Desired ownership from a deployment's live fleet, resolved without file I/O. */
export interface FleetAuthorization {
  readonly agentId: string
  readonly account: string
  readonly status: 'active' | 'paused' | 'takeover' | 'released'
  readonly revision: number
  readonly treeVersion: number
  readonly tree?: AgentRuntimeOptions['tree']
  readonly profile: NonNullable<AgentRuntimeOptions['profile']>
  readonly spending: NonNullable<AgentRuntimeOptions['quota']['spending']>
  readonly takeover?: { readonly operator: string; readonly since: number; readonly leaseId?: string; readonly expiresAt?: number }
  readonly utcOffsetMinutes: number
  current(): boolean
  activeNow(): boolean
}

/** The deployment binds its authenticated transport to this account reference. */
export type FleetRuntimeOptions = Omit<AgentRuntimeOptions, 'tree' | 'profile'> & {
  readonly account: string
  /** Separate transport kept open while the NPC runtime is under external takeover. */
  readonly takeoverTransport?: TransportAdapter
  /** Durable command store for takeover recovery. */
  readonly takeoverStore?: TakeoverCommandStore
}

/** Command submitted by an external operator through a valid takeover lease. */
export interface ExternalTakeoverCommand {
  readonly action: string
  readonly args: JsonObject
  readonly intentId?: string
  readonly idempotencyKey?: string
}

/** Returned after the old writer has drained or the new writer has observed the game. */
export interface FleetAcknowledgement extends Pick<FleetAuthorization, 'agentId' | 'account' | 'revision' | 'status' | 'treeVersion' | 'takeover'> {
  readonly connected: boolean
}

/** A fenced external-control view issued after the NPC runtime has stopped. */
export interface ExternalTakeoverLease {
  readonly agentId: string
  readonly account: string
  readonly operator: string
  readonly leaseId: string
  readonly expiresAt?: number
  current(): boolean
}

const nodeTimers: TimerPort = {
  set: (callback, milliseconds) => setTimeout(callback, milliseconds),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (typeof left !== typeof right || left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((value, index) => sameJson(value, right[index]))
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const compareKeys = (leftKey: string, rightKey: string): number => leftKey.localeCompare(rightKey)
  const leftKeys = Object.keys(leftRecord).sort(compareKeys)
  const rightKeys = Object.keys(rightRecord).sort(compareKeys)
  return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && sameJson(leftRecord[key], rightRecord[key]))
}

function takeoverNeedsReconciliation(record: TakeoverCommandRecord): boolean {
  return record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown' || (record.state === 'failed' && record.resourceReservation !== undefined)
}

/** Hosts many agent runtimes in one process. */
export class GameAgentHost extends Service {
  private readonly proposals: ProposalHost
  private readonly config: GameAgentHostConfig
  private readonly agents = new Map<string, HostedAgent>()
  private readonly authorizations = new Map<string, FleetAuthorization>()
  private readonly generations = new Map<string, symbol>()
  private readonly transitions = new Map<string, Promise<unknown>>()
  private readonly checkpoints = new InMemoryCheckpointStore()
  private readonly externalTakeovers = new Map<string, ExternalTakeoverLease>()
  private readonly takeoverChannels = new Map<string, TakeoverChannel>()
  private readonly takeoverStores = new Map<string, TakeoverCommandStore>()
  private readonly resourceOwners = new Map<string, ResourceOwnerLease>()
  /** Last owner epoch requested for each agent, including requests whose response was lost. */
  private readonly resourceEpochs = new Map<string, number>()
  private readonly resourceCoordinators = new Map<string, ResourceCoordinator>()
  private readonly ownerId: string
  /** Monotonic process generation used when a deployment reuses a stable ownerId after restart. */
  private readonly processGeneration: MonotonicGenerationSource
  private readonly ownerInstanceId = randomUUID()

  constructor(ctx: Context, config: GameAgentHostConfig) {
    super(ctx, 'gameAgents')
    this.proposals = new ProposalHost(ctx)
    this.config = config
    this.ownerId = config.ownerId ?? `host:${randomUUID()}`
    this.processGeneration = config.processGeneration ?? systemGenerationSource
    ctx.effect(() => () => this.stopAll())
  }

  /**
   * Start an agent and begin scheduling it.
   * @throws Error when an agent with the same id is already hosted.
   */
  async spawn(options: AgentRuntimeOptions): Promise<AgentRuntime> {
    if (this.authorizations.has(options.agentId)) throw new Error(`Agent ${options.agentId} is fleet-managed`)
    if (this.generations.has(options.agentId)) throw new Error(`Agent ${options.agentId} is already running`)
    return this.replace(options.agentId, current => this.start(options, current))
  }

  /** Fence old handles before queuing a replacement, even when the same fleet grant is reused. */
  private replace<T>(agentId: string, operation: (current: () => boolean) => Promise<T>): Promise<T> {
    const generation = Symbol(agentId)
    this.generations.set(agentId, generation)
    const current = () => this.generations.get(agentId) === generation
    return this.serialize(agentId, async () => {
      if (!current()) throw new Error(`Agent startup superseded for ${agentId}`)
      try {
        return await operation(current)
      } finally {
        if (current() && !this.agents.has(agentId)) this.generations.delete(agentId)
      }
    })
  }

  /** Serialize changes to one account without blocking unrelated runtimes. */
  private async serialize<T>(agentId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.transitions.get(agentId) ?? Promise.resolve()
    const pending = previous.then(operation, operation)
    this.transitions.set(agentId, pending)
    try {
      return await pending
    } finally {
      if (this.transitions.get(agentId) === pending) this.transitions.delete(agentId)
    }
  }

  private async acquireResourceOwner(control: FleetAuthorization, options: FleetRuntimeOptions, requireRuntimeFence = true): Promise<ResourceOwnerLease | undefined> {
    const coordinator = options.resourceCoordinator as FencedResourceCoordinator | undefined
    if (coordinator?.acquireOwner === undefined) return undefined
    if (requireRuntimeFence && options.transport.capabilities.supportsDispatchFence !== true) throw new GameAgentError('NPC runtime transport does not enforce dispatch fences', 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED')
    const previousCoordinator = this.resourceCoordinators.get(control.agentId) as FencedResourceCoordinator | undefined
    const previousOwner = this.resourceOwners.get(control.agentId)
    if (previousOwner !== undefined && previousCoordinator !== undefined && previousCoordinator !== coordinator) {
      try {
        await previousCoordinator.releaseOwner(previousOwner)
      } catch (error) {
        if (!(error instanceof GameAgentError && error.code === 'RESOURCE_OWNER_STALE')) throw error
      }
      this.resourceOwners.delete(control.agentId)
      this.resourceCoordinators.delete(control.agentId)
    }
    const now = this.config.clock.now()
    let previous = this.resourceOwners.get(control.agentId)
    if (previous !== undefined && this.resourceCoordinators.get(control.agentId) === coordinator && coordinator.currentOwner !== undefined) {
      const observed = await coordinator.currentOwner(control.agentId, now)
      if (observed === undefined) {
        this.resourceOwners.delete(control.agentId)
        this.resourceCoordinators.delete(control.agentId)
        previous = undefined
      } else {
        previous = observed
        this.resourceOwners.set(control.agentId, observed)
      }
    }
    const sameHost = previous !== undefined && this.resourceCoordinators.get(control.agentId) === coordinator && previous.ownerId === this.ownerId && previous.instanceId === this.ownerInstanceId
    const lastRequestedEpoch = this.resourceEpochs.get(control.agentId)
    const generatedEpoch = sameHost && previous !== undefined && previous.leaseUntil > now
      ? previous.epoch
      : await this.processGeneration.next(this.ownerId)
    const requestedEpoch = sameHost && previous !== undefined && previous.leaseUntil > now
      ? previous.epoch
      : sameHost
        ? Math.max(control.revision, generatedEpoch, previous?.epoch === undefined ? 0 : previous.epoch + 1, (lastRequestedEpoch ?? -1) + 1)
        : Math.max(control.revision, generatedEpoch, (lastRequestedEpoch ?? -1) + 1)
    this.resourceEpochs.set(control.agentId, requestedEpoch)
    const owner = await coordinator.acquireOwner({ agentId: control.agentId, ownerId: this.ownerId, epoch: requestedEpoch, instanceId: this.ownerInstanceId }, now)
    this.resourceOwners.set(control.agentId, owner)
    this.resourceEpochs.set(control.agentId, owner.epoch)
    this.resourceCoordinators.set(control.agentId, coordinator)
    return owner
  }

  private async releaseResourceOwner(agentId: string): Promise<void> {
    const owner = this.resourceOwners.get(agentId)
    const coordinator = this.resourceCoordinators.get(agentId) as FencedResourceCoordinator | undefined
    if (owner !== undefined && coordinator?.releaseOwner !== undefined) {
      try {
        await coordinator.releaseOwner(owner)
      } catch (error) {
        if (error instanceof GameAgentError && error.code === 'RESOURCE_OWNER_STALE') {
          this.resourceOwners.delete(agentId)
          this.resourceCoordinators.delete(agentId)
          this.resourceEpochs.delete(agentId)
          return
        }
        this.resourceOwners.set(agentId, owner)
        this.resourceCoordinators.set(agentId, coordinator)
        throw error
      }
    }
    this.resourceOwners.delete(agentId)
    this.resourceCoordinators.delete(agentId)
    this.resourceEpochs.delete(agentId)
  }

  private async persistTakeover(channel: TakeoverChannel): Promise<void> {
    if (channel.store === undefined) return
    const write = () => channel.store!.save(channel.agentId, [...channel.records.values()].sort((left, right) => left.intent.intentId.localeCompare(right.intent.intentId)))
    const pending = channel.writes.then(write, write)
    channel.writes = pending
    await pending
  }

  private scheduleTakeoverResourceRenewal(channel: TakeoverChannel): void {
    if (channel.renewalTimer !== undefined) (this.config.timers ?? nodeTimers).clear(channel.renewalTimer)
    const reservations = [...channel.records.values()].filter(record => (record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown') && record.resourceReservation !== undefined)
    if (channel.resourceCoordinator === undefined || (reservations.length === 0 && channel.resourceOwner === undefined)) {
      channel.renewalTimer = undefined
      return
    }
    const leaseUntil = reservations.map(record => record.resourceReservation!.leaseUntil)
    if (channel.resourceOwner !== undefined) leaseUntil.push(channel.resourceOwner.leaseUntil)
    const earliest = Math.min(...leaseUntil)
    const delay = Math.max(1, Math.floor(Math.max(1, earliest - this.config.clock.now()) / 2))
    const timers = this.config.timers ?? nodeTimers
    channel.renewalTimer = timers.set(() => {
      channel.renewalTimer = undefined
      const operation = this.renewTakeoverResources(channel).catch(async error => {
        const reason = error instanceof Error ? error.message : String(error)
        const now = this.config.clock.now()
        for (const record of channel.records.values()) if (record.resourceReservation !== undefined && (record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown')) channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason, updatedAt: now })
        try { await this.persistTakeover(channel) } catch { /* Keep the in-memory uncertainty visible to the current lease. */ }
        this.scheduleTakeoverResourceRenewal(channel)
      })
      channel.operations.add(operation)
      void operation.finally(() => channel.operations.delete(operation))
    }, delay)
  }

  private async renewTakeoverResources(channel: TakeoverChannel): Promise<void> {
    if (this.takeoverChannels.get(channel.agentId) !== channel || channel.resourceCoordinator === undefined) return
    const now = this.config.clock.now()
    const lease = this.externalTakeovers.get(channel.agentId)
    if (lease === undefined || !lease.current()) {
      for (const record of channel.records.values()) if (record.resourceReservation !== undefined && (record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown')) channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason: 'takeover lease expired before resource renewal', updatedAt: now })
      await this.persistTakeover(channel)
      return
    }
    if (channel.resourceOwner !== undefined && (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner !== undefined) {
      const owner = await (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner(channel.resourceOwner, now)
      if (owner === undefined) {
        for (const record of channel.records.values()) if (record.resourceReservation !== undefined && (record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown')) channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason: 'resource owner lease could not be renewed', updatedAt: now })
        await this.persistTakeover(channel)
        this.scheduleTakeoverResourceRenewal(channel)
        return
      }
      channel.resourceOwner = owner
      this.resourceOwners.set(channel.agentId, owner)
    }
    let changed = false
    for (const record of [...channel.records.values()]) {
      if (record.resourceReservation === undefined || (record.state !== 'pending' && record.state !== 'accepted' && record.state !== 'unknown')) continue
      const current = channel.records.get(record.intent.intentId)
      if (current === undefined || current.resourceReservation !== record.resourceReservation || (current.state !== 'pending' && current.state !== 'accepted' && current.state !== 'unknown')) continue
      const reservation = await channel.resourceCoordinator.renew(record.resourceReservation, now)
      const latest = channel.records.get(record.intent.intentId)
      if (latest === undefined || latest.resourceReservation !== record.resourceReservation || (latest.state !== 'pending' && latest.state !== 'accepted' && latest.state !== 'unknown')) continue
      if (reservation === undefined) {
        channel.records.set(record.intent.intentId, { ...latest, state: 'unknown', reason: 'resource reservation lease could not be renewed', updatedAt: now })
      } else {
        channel.records.set(record.intent.intentId, { ...latest, resourceReservation: reservation, ...(channel.resourceOwner === undefined ? {} : { intent: { ...latest.intent, dispatchFence: channel.resourceOwner } }), updatedAt: now })
      }
      changed = true
    }
    if (changed) await this.persistTakeover(channel)
    this.scheduleTakeoverResourceRenewal(channel)
  }

  private unresolvedTakeover(channel: TakeoverChannel): boolean {
    return [...channel.records.values()].some(record => record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown')
  }

  private async applyTakeoverReceipt(channel: TakeoverChannel, record: TakeoverCommandRecord, receipt: CommandReceipt): Promise<void> {
    let settlementRecord = record
    if (record.resourceReservation !== undefined && channel.resourceCoordinator !== undefined && receipt.kind !== 'accepted') {
      try {
        if (channel.resourceOwner !== undefined && (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner !== undefined) {
          const renewed = await (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner(channel.resourceOwner, this.config.clock.now())
          if (renewed === undefined) throw new GameAgentError('Takeover resource owner lease is stale', 'RESOURCE_OWNER_STALE')
          channel.resourceOwner = renewed
          this.resourceOwners.set(channel.agentId, renewed)
        }
        const reservation = await channel.resourceCoordinator.renew(record.resourceReservation, this.config.clock.now())
        if (reservation === undefined) throw new GameAgentError('Takeover resource reservation lease is stale', 'RESOURCE_STALE')
        settlementRecord = { ...record, resourceReservation: reservation, updatedAt: this.config.clock.now() }
        channel.records.set(record.intent.intentId, settlementRecord)
        await this.persistTakeover(channel)
        if (receipt.kind === 'completed') await channel.resourceCoordinator.commit(reservation)
        else await channel.resourceCoordinator.release(reservation)
      } catch (error) {
        const uncertain = { ...settlementRecord, state: 'unknown' as const, reason: error instanceof Error ? error.message : String(error), updatedAt: this.config.clock.now() }
        channel.records.set(record.intent.intentId, uncertain)
        await this.persistTakeover(channel)
        throw error
      }
    }
    const state = receipt.kind === 'completed' ? 'succeeded' : receipt.kind === 'accepted' ? 'accepted' : 'rejected'
    channel.records.set(record.intent.intentId, {
      ...settlementRecord,
      state,
      receipt,
      ...(receipt.kind === 'accepted' ? { correlationId: receipt.correlationId } : {}),
      ...(receipt.kind === 'rejected' ? { reason: receipt.reason } : {}),
      updatedAt: this.config.clock.now(),
    })
    await this.persistTakeover(channel)
    this.scheduleTakeoverResourceRenewal(channel)
  }

  private async applyTakeoverReceiptOnce(channel: TakeoverChannel, record: TakeoverCommandRecord, receipt: CommandReceipt): Promise<void> {
    const intentId = record.intent.intentId
    const previous = channel.receiptOperations.get(intentId) ?? Promise.resolve()
    const operation = previous.then(async () => {
      const current = channel.records.get(intentId)
      if (current?.state === 'succeeded' || current?.state === 'rejected') return
      if (receipt.kind === 'accepted' && current?.state === 'accepted') return
      await this.applyTakeoverReceipt(channel, current ?? record, receipt)
    })
    channel.receiptOperations.set(intentId, operation)
    try {
      await operation
    } finally {
      if (channel.receiptOperations.get(intentId) === operation) channel.receiptOperations.delete(intentId)
    }
  }

  private async recoverTakeover(channel: TakeoverChannel): Promise<void> {
    if (channel.resourceOwner !== undefined && (channel.resourceCoordinator as FencedResourceCoordinator | undefined)?.renewOwner !== undefined) {
      const renewed = await (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner(channel.resourceOwner, this.config.clock.now())
      if (renewed === undefined) throw new GameAgentError('Takeover resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      channel.resourceOwner = renewed
    }
    for (const record of [...channel.records.values()]) {
      const recoverable = record.state === 'pending' || record.state === 'accepted' || record.state === 'unknown'
      if (!recoverable) {
        if (record.state === 'failed' && record.resourceReservation !== undefined) {
          channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason: 'failed takeover record still owns a resource reservation', updatedAt: this.config.clock.now() })
          await this.persistTakeover(channel)
        }
        continue
      }
      let recoveredRecord = record
      if (record.resourceReservation !== undefined && channel.resourceCoordinator === undefined) {
        channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason: 'resource reservation cannot be recovered without its coordinator', updatedAt: this.config.clock.now() })
        await this.persistTakeover(channel)
        continue
      }
      if (record.resourceReservation !== undefined && channel.resourceCoordinator !== undefined) {
        const owner = channel.resourceOwner
        let reservation = await channel.resourceCoordinator.recover(record.agentId, record.intent.intentId, this.config.clock.now(), owner)
        if (reservation === undefined && owner !== undefined) {
          const transfer = (channel.resourceCoordinator as { transfer?: (agentId: string, intentId: string, owner: ResourceOwnerLease, now: number) => Promise<ResourceReservation | undefined> }).transfer
          if (transfer !== undefined) reservation = await transfer.call(channel.resourceCoordinator, record.agentId, record.intent.intentId, owner, this.config.clock.now())
        }
        if (reservation === undefined) {
          channel.records.set(record.intent.intentId, { ...record, state: 'unknown', reason: 'resource reservation could not be recovered under the current owner', updatedAt: this.config.clock.now() })
          await this.persistTakeover(channel)
          continue
        }
        recoveredRecord = {
          ...record,
          intent: channel.resourceOwner === undefined ? record.intent : { ...record.intent, dispatchFence: channel.resourceOwner },
          resourceReservation: reservation,
          updatedAt: this.config.clock.now(),
        }
        channel.records.set(record.intent.intentId, recoveredRecord)
      }
      if (channel.resourceOwner !== undefined) {
        recoveredRecord = {
          ...recoveredRecord,
          intent: { ...recoveredRecord.intent, dispatchFence: channel.resourceOwner },
          updatedAt: this.config.clock.now(),
        }
        channel.records.set(record.intent.intentId, recoveredRecord)
      }
      if (recoveredRecord.state === 'accepted' && recoveredRecord.correlationId && channel.transport.capabilities.canQueryCommand === true && channel.transport.queryCommand !== undefined) {
        try {
          const status = await channel.transport.queryCommand(recoveredRecord.correlationId)
          if (status.kind === 'succeeded') await this.applyTakeoverReceiptOnce(channel, recoveredRecord, { kind: 'completed', outcome: status.outcome })
          else if (status.kind === 'failed') await this.applyTakeoverReceiptOnce(channel, recoveredRecord, { kind: 'rejected', reason: status.reason })
        } catch (error) {
          const uncertain = { ...recoveredRecord, state: 'unknown' as const, reason: error instanceof Error ? error.message : String(error), updatedAt: this.config.clock.now() }
          channel.records.set(recoveredRecord.intent.intentId, uncertain)
          await this.persistTakeover(channel)
        }
      } else if (recoveredRecord.state === 'pending') {
        if (recoveredRecord.leaseId !== channel.leaseId || !channel.transport.capabilities.honorsIdempotencyKey) {
          channel.records.set(recoveredRecord.intent.intentId, { ...recoveredRecord, state: 'unknown', updatedAt: this.config.clock.now() })
          await this.persistTakeover(channel)
          continue
        }
        try {
          await this.applyTakeoverReceiptOnce(channel, recoveredRecord, await this.sendTakeoverIntent(channel, recoveredRecord.intent))
        } catch (error) {
          channel.records.set(recoveredRecord.intent.intentId, { ...recoveredRecord, state: 'unknown', reason: error instanceof Error ? error.message : String(error), updatedAt: this.config.clock.now() })
          await this.persistTakeover(channel)
        }
      }
    }
  }

  private async openTakeoverChannel(agentId: string, account: string, leaseId: string, options: FleetRuntimeOptions, resourceOwner?: ResourceOwnerLease): Promise<void> {
    const transport = options.takeoverTransport
    if (transport === undefined) return
    const takeoverStore = options.takeoverStore ?? this.takeoverStores.get(agentId)
    if (transport === options.transport) throw new GameAgentError('Takeover transport must be independent from the NPC runtime transport', 'TAKEOVER_TRANSPORT_REUSED')
    if (resourceOwner !== undefined && transport.capabilities.supportsDispatchFence !== true) throw new GameAgentError('Takeover transport does not enforce dispatch fences', 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED')
    try {
      await transport.connect()
      const actions = new Map((await transport.listActions()).map(action => [action.name, action] as const))
      const records = new Map<string, TakeoverCommandRecord>()
      for (const record of await takeoverStore?.load(agentId) ?? []) if (record.agentId === agentId && record.account === account) records.set(record.intent.intentId, structuredClone(record))
      const channel: TakeoverChannel = {
        transport, ...(takeoverStore === undefined ? {} : { store: takeoverStore }), records,
        actions, agentId, account, leaseId, ids: options.ids, ...(resourceOwner === undefined ? {} : { resourceOwner }),
        ...(options.resourceCoordinator === undefined ? {} : { resourceCoordinator: options.resourceCoordinator }),
        unsubscribe: () => {}, operations: new Set(), receiptOperations: new Map(), writes: Promise.resolve(),
      }
      const unsubscribe = transport.subscribe(raw => {
        if (raw.agentId !== channel.agentId || raw.correlationId === undefined || raw.settlement === undefined) return
        const record = [...channel.records.values()].find(item => item.correlationId === raw.correlationId)
        if (record === undefined) return
        const receipt: CommandReceipt = raw.settlement === 'succeeded'
          ? { kind: 'completed', outcome: raw.fields }
          : { kind: 'rejected', reason: 'game server reported command failure' }
        const operation = this.applyTakeoverReceiptOnce(channel, record, receipt).catch(() => {})
        channel.operations.add(operation)
        void operation.finally(() => channel.operations.delete(operation))
      })
      ;(channel as { unsubscribe: () => void }).unsubscribe = unsubscribe
      this.takeoverChannels.set(agentId, channel)
      await this.recoverTakeover(channel)
      this.scheduleTakeoverResourceRenewal(channel)
    } catch (error) {
      this.takeoverChannels.delete(agentId)
      this.externalTakeovers.delete(agentId)
      await transport.close()
      throw error
    }
  }

  private async closeTakeoverChannel(agentId: string): Promise<void> {
    const channel = this.takeoverChannels.get(agentId)
    if (channel === undefined) return
    this.takeoverChannels.delete(agentId)
    channel.unsubscribe()
    if (channel.renewalTimer !== undefined) (this.config.timers ?? nodeTimers).clear(channel.renewalTimer)
    await Promise.allSettled([...channel.operations])
    await Promise.allSettled([...channel.receiptOperations.values()])
    await channel.writes.catch(() => {})
    await channel.transport.close()
  }

  /** List actions available to an external operator under a live takeover lease. */
  listTakeoverActions(lease: ExternalTakeoverLease): readonly ActionSpec[] {
    this.assertTakeoverLease(lease)
    const channel = this.takeoverChannels.get(lease.agentId)
    if (channel === undefined || channel.leaseId !== lease.leaseId) throw new GameAgentError('No takeover transport is connected', 'TAKEOVER_CHANNEL_UNAVAILABLE')
    return structuredClone([...channel.actions.values()])
  }

  /** Send one operator command through the independent takeover transport and persist its recovery record before sending. */
  async sendTakeover(lease: ExternalTakeoverLease, command: ExternalTakeoverCommand): Promise<CommandReceipt> {
    return this.serialize(lease.agentId, () => this.sendTakeoverSerialized(lease, command))
  }

  private async sendTakeoverIntent(channel: TakeoverChannel, intent: GameIntent): Promise<CommandReceipt> {
    const timeoutMs = this.config.takeoverSendTimeoutMs ?? 30_000
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new GameAgentError('Takeover send timeout must be positive', 'TAKEOVER_SEND_TIMEOUT_INVALID')
    const controller = new AbortController()
    const pendingSend = channel.transport.send(intent, controller.signal)
    return new Promise<CommandReceipt>((resolve, reject) => {
      const timeoutHandle = setTimeout(() => {
        controller.abort()
        reject(new GameAgentError('Takeover command send timed out', 'TAKEOVER_SEND_TIMEOUT'))
      }, timeoutMs)
      pendingSend.then(value => { clearTimeout(timeoutHandle); resolve(value) }, error => { clearTimeout(timeoutHandle); reject(error) })
    })
  }

  private async sendTakeoverSerialized(lease: ExternalTakeoverLease, command: ExternalTakeoverCommand): Promise<CommandReceipt> {
    this.assertTakeoverLease(lease)
    const channel = this.takeoverChannels.get(lease.agentId)
    if (channel === undefined || channel.leaseId !== lease.leaseId) throw new GameAgentError('No takeover transport is connected', 'TAKEOVER_CHANNEL_UNAVAILABLE')
    const action = channel.actions.get(command.action)
    if (action === undefined) throw new GameAgentError(`Action ${command.action} is not exposed to the takeover channel`, 'TAKEOVER_ACTION_UNAVAILABLE')
    const violations = validateJson(action.parameters, command.args)
    if (violations.length > 0) throw new GameAgentError('Takeover command arguments are invalid', 'TAKEOVER_INVALID_ARGS')
    if (this.unresolvedTakeover(channel)) throw new GameAgentError('An earlier takeover command requires reconciliation', 'TAKEOVER_COMMAND_UNCERTAIN')
    if (channel.resourceOwner !== undefined && (channel.resourceCoordinator as FencedResourceCoordinator | undefined)?.renewOwner !== undefined) {
      const renewed = await (channel.resourceCoordinator as FencedResourceCoordinator).renewOwner(channel.resourceOwner, this.config.clock.now())
      if (renewed === undefined) throw new GameAgentError('Takeover resource owner lease is stale', 'RESOURCE_OWNER_STALE')
      channel.resourceOwner = renewed
    }
    const intentId = command.intentId ?? channel.ids.next('takeover-intent')
    const existing = [...channel.records.values()].find(record => record.intent.intentId === intentId || record.intent.idempotencyKey === command.idempotencyKey)
    if (existing !== undefined) {
      const sameIdentity = existing.intent.agentId === lease.agentId && existing.intent.action === command.action && existing.intent.idempotencyKey === (command.idempotencyKey ?? `${lease.agentId}:${intentId}`) && sameJson(existing.intent.args, command.args)
      if (!sameIdentity) throw new GameAgentError('Takeover command identity conflicts with an existing record', 'TAKEOVER_COMMAND_CONFLICT')
      if (existing.receipt !== undefined) return existing.receipt
      throw new GameAgentError('Takeover command is already in flight', 'TAKEOVER_COMMAND_PENDING')
    }
    const intent: GameIntent = {
      intentId, agentId: lease.agentId, action: command.action, args: structuredClone(command.args), source: 'operator', issuedAt: this.config.clock.now(),
      idempotencyKey: command.idempotencyKey ?? `${lease.agentId}:${intentId}`,
      ...(channel.resourceOwner === undefined ? {} : { dispatchFence: channel.resourceOwner }),
    }
    let resourceReservation: ResourceReservation | undefined
    const costs = channel.actions.get(command.action)?.semantics?.costs ?? []
    if (costs.length && channel.resourceCoordinator !== undefined) {
      const result = await channel.resourceCoordinator.reserve({ agentId: lease.agentId, intentId, costs, now: intent.issuedAt, ...(channel.resourceOwner === undefined ? {} : { owner: channel.resourceOwner }) })
      if (!result.granted) throw new GameAgentError('Shared resource capacity is unavailable to the takeover command', 'RESOURCE_UNAVAILABLE')
      resourceReservation = result.reservation
    }
    const record: TakeoverCommandRecord = { format: 'game-agent.takeover/v1', agentId: lease.agentId, account: lease.account, leaseId: lease.leaseId, intent, state: 'pending', issuedAt: intent.issuedAt, updatedAt: intent.issuedAt, ...(resourceReservation === undefined ? {} : { resourceReservation }) }
    channel.records.set(intentId, record)
    try {
      await this.persistTakeover(channel)
    } catch (error) {
      if (resourceReservation !== undefined && channel.resourceCoordinator !== undefined) {
        try {
          await channel.resourceCoordinator.release(resourceReservation)
          channel.records.delete(intentId)
        } catch (releaseError) {
          channel.records.set(intentId, { ...record, state: 'unknown', reason: releaseError instanceof Error ? releaseError.message : String(releaseError), updatedAt: this.config.clock.now() })
          try { await this.persistTakeover(channel) } catch { /* Keep the in-memory uncertainty visible to the current lease. */ }
        }
      } else channel.records.delete(intentId)
      throw error
    }
    try {
      await this.applyTakeoverReceiptOnce(channel, record, await this.sendTakeoverIntent(channel, intent))
      const receipt = channel.records.get(intentId)?.receipt
      if (receipt === undefined) throw new GameAgentError('Takeover command did not produce a receipt', 'TAKEOVER_RECEIPT_MISSING')
      return receipt
    } catch (error) {
      const latest = channel.records.get(intentId) ?? record
      channel.records.set(intentId, { ...latest, state: 'unknown', reason: error instanceof Error ? error.message : String(error), updatedAt: this.config.clock.now() })
      await this.persistTakeover(channel)
      throw error
    }
  }

  private assertTakeoverLease(lease: ExternalTakeoverLease): void {
    const current = this.externalTakeovers.get(lease.agentId)
    if (current === undefined || current !== lease || current.account !== lease.account || current.leaseId !== lease.leaseId || !current.current()) throw new GameAgentError('Takeover lease is stale or expired', 'STALE_TAKEOVER')
  }

  /**
   * Apply the latest deployment grant. Revoke dispatch synchronously, before waiting
   * for startup, in-flight commands or checkpoint writes from a previous owner.
   */
  async applyFleet(control: FleetAuthorization, options: FleetRuntimeOptions): Promise<FleetAcknowledgement> {
    const { agentId, account, status, revision, treeVersion } = control
    if (options.agentId !== agentId || options.account !== account) throw new Error(`Account binding mismatch for ${agentId}`)
    const previous = this.authorizations.get(agentId)
    if (!control.current() || (previous && (previous.account !== account || revision < previous.revision))) {
      throw new Error(`Stale fleet authorization for ${agentId}`)
    }
    if (status === 'active' && previous?.status === 'takeover' && this.takeoverChannels.get(agentId) !== undefined && this.unresolvedTakeover(this.takeoverChannels.get(agentId)!)) {
      throw new GameAgentError('Cannot hand back an agent with unresolved takeover commands', 'TAKEOVER_COMMAND_UNCERTAIN')
    }
    if (status === 'active') {
      const takeoverStore = options.takeoverStore ?? this.takeoverStores.get(agentId)
      const records = takeoverStore === undefined ? [] : await takeoverStore.load(agentId)
      if (records.some(record => record.account === account && takeoverNeedsReconciliation(record))) {
        throw new GameAgentError('Cannot hand back an agent with unresolved takeover commands', 'TAKEOVER_COMMAND_UNCERTAIN')
      }
    }
    if (!previous && (this.agents.has(agentId) || this.transitions.has(agentId))) throw new Error(`Agent ${agentId} is already running`)
    for (const owner of this.authorizations.values()) {
      if (owner.agentId !== agentId && owner.account === account && (owner.status !== 'released' || this.transitions.has(owner.agentId) || this.agents.has(owner.agentId))) {
        throw new Error(`Account is already assigned to ${owner.agentId}`)
      }
    }
    this.authorizations.set(agentId, control)
    if (status === 'takeover' && options.takeoverStore !== undefined) this.takeoverStores.set(agentId, options.takeoverStore)
    const stale = () => new Error(`Fleet authorization superseded for ${agentId}`)
    return this.replace(agentId, async live => {
      const current = () => live() && control.current()
      let acquiredOwner: ResourceOwnerLease | undefined
      try {
        if (status === 'active') {
          const channel = this.takeoverChannels.get(agentId)
          if (channel !== undefined && this.unresolvedTakeover(channel)) throw new GameAgentError('Cannot hand back an agent with unresolved takeover commands', 'TAKEOVER_COMMAND_UNCERTAIN')
          const takeoverStore = options.takeoverStore ?? this.takeoverStores.get(agentId)
          const records = takeoverStore === undefined ? [] : await takeoverStore.load(agentId)
          if (records.some(record => record.account === account && takeoverNeedsReconciliation(record))) {
            throw new GameAgentError('Cannot hand back an agent with unresolved takeover commands', 'TAKEOVER_COMMAND_UNCERTAIN')
          }
        }
        if (!current()) throw stale()
        await this.disconnect(agentId)
        if (!current()) throw stale()
        await this.closeTakeoverChannel(agentId)
        if (status === 'takeover') {
          const takeover = control.takeover
          if (takeover?.leaseId) {
            acquiredOwner = await this.acquireResourceOwner(control, options, false)
            const lease: ExternalTakeoverLease = Object.freeze({
              agentId, account, operator: takeover.operator, leaseId: takeover.leaseId,
              ...(takeover.expiresAt === undefined ? {} : { expiresAt: takeover.expiresAt }),
              current: () => this.externalTakeovers.get(agentId) === lease && control.current() &&
                (lease.expiresAt === undefined || this.config.clock.now() < lease.expiresAt),
            })
            this.externalTakeovers.set(agentId, lease)
            await this.openTakeoverChannel(agentId, account, takeover.leaseId, options, acquiredOwner)
          } else {
            this.externalTakeovers.delete(agentId)
            await this.releaseResourceOwner(agentId)
          }
        } else {
          this.externalTakeovers.delete(agentId)
          if (status !== 'active') await this.releaseResourceOwner(agentId)
        }
        if (status === 'active') {
          const { tree, profile, spending } = control
          if (tree?.version !== treeVersion) throw new Error(`Missing fleet tree version for ${agentId}`)
          const ceiling = options.quota.spending
          if (ceiling && ceiling.currency !== spending.currency) throw new Error(`Conflicting spending currencies for ${agentId}`)
          const prefixPath = (path: string): string => path === 'root' ? 'root/0' : 'root/0' + path.slice('root'.length)
          const prefixLimits = (limits: DecisionLimits | undefined): DecisionLimits | undefined => {
            if (limits?.path === undefined) return limits
            return { ...limits, path: prefixPath(limits.path) }
          }
          const prefixBudget = (budget: DecisionBudget): DecisionBudget => {
            const limits = prefixLimits(budget.limits)
            return limits === budget.limits ? budget : new DecisionBudget(limits!)
          }
          const decisionBudget = prefixLimits(options.decisionBudget)
          const prefixBudgets = options.budgets?.map(prefixBudget)
          acquiredOwner = await this.acquireResourceOwner(control, options)
          const runtime = await this.start({
            ...options, tree, profile,
            ...(acquiredOwner === undefined ? {} : { resourceOwner: acquiredOwner }),
            ...(decisionBudget === undefined ? {} : { decisionBudget }),
            ...(prefixBudgets === undefined ? {} : { budgets: prefixBudgets }),
            checkpoint: options.checkpoint ?? this.checkpoints,
            quota: {
              ...options.quota,
              dayOffsetMinutes: control.utcOffsetMinutes,
              spending: ceiling === undefined ? spending : {
                currency: spending.currency,
                dailyLimit: Math.min(spending.dailyLimit, ceiling.dailyLimit),
                totalLimit: Math.min(spending.totalLimit, ceiling.totalLimit),
              },
            },
            isActive: () => control.activeNow() && (options.isActive?.() ?? true),
          }, current)
          if (!current() || options.canDispatch?.() === false || !runtime.status().connected) {
            await this.disconnect(agentId)
            throw stale()
          }
        }
        return { agentId, account, status, revision, treeVersion, ...(control.takeover === undefined ? {} : { takeover: structuredClone(control.takeover) }), connected: this.agents.has(agentId) }
      } catch (error) {
        if (acquiredOwner !== undefined) await this.releaseResourceOwner(agentId)
        this.externalTakeovers.delete(agentId)
        throw error
      }
    })
  }

  private async start(options: AgentRuntimeOptions, current: () => boolean): Promise<AgentRuntime> {
    if (this.agents.has(options.agentId)) throw new Error(`Agent ${options.agentId} is already running`)
    const canDispatch = () => current() && (options.canDispatch?.() ?? true)
    const runtime = new AgentRuntime({ ...options, canDispatch }, this.proposals)
    await runtime.start()
    if (!current()) {
      await runtime.stop()
      throw new Error(`Agent startup superseded for ${options.agentId}`)
    }
    const scheduler = new AgentScheduler(runtime, {
      clock: this.config.clock,
      timers: this.config.timers ?? nodeTimers,
      heartbeatMs: this.config.heartbeatMs ?? 60_000,
      initialBackoffMs: this.config.initialBackoffMs ?? 1_000,
      maxBackoffMs: this.config.maxBackoffMs ?? 5 * 60_000,
      onFault: (error, failures) => {
        options.trace.write({
          at: this.config.clock.now(),
          agentId: options.agentId,
          category: 'fault',
          name: 'step.failed',
          tags: [],
          detail: { message: error instanceof Error ? error.message : String(error), consecutiveFailures: failures },
        })
      },
    })
    this.agents.set(options.agentId, { runtime, scheduler })
    scheduler.start()
    return runtime
  }

  /** Status of every hosted agent. */
  list(): AgentStatus[] {
    return [...this.agents.values()].map((agent) => agent.runtime.status())
  }

  /** Runtime of one agent. */
  get(agentId: string): AgentRuntime | undefined {
    return this.agents.get(agentId)?.runtime
  }

  /** Read the external operator lease after the NPC runtime has been fenced. */
  takeover(agentId: string): ExternalTakeoverLease | undefined {
    const lease = this.externalTakeovers.get(agentId)
    return lease?.current() ? lease : undefined
  }

  /** Reevaluate immediately when an external admission condition changes. */
  wake(agentId: string): void {
    this.agents.get(agentId)?.scheduler.wake()
  }

  /** Stop scheduling and disconnect one agent. */
  async stop(agentId: string): Promise<void> {
    this.generations.delete(agentId)
    return this.serialize(agentId, async () => {
      await this.disconnect(agentId)
      await this.closeTakeoverChannel(agentId)
      this.externalTakeovers.delete(agentId)
      this.takeoverStores.delete(agentId)
      await this.releaseResourceOwner(agentId)
    })
  }

  private async disconnect(agentId: string): Promise<void> {
    const hosted = this.agents.get(agentId)
    if (hosted === undefined) return
    await hosted.scheduler.drain()
    await hosted.runtime.stop()
    this.agents.delete(agentId)
  }

  /** Stop every hosted agent. */
  async stopAll(): Promise<void> {
    const ids = new Set([...this.agents.keys(), ...this.transitions.keys(), ...this.takeoverChannels.keys(), ...this.resourceOwners.keys(), ...this.externalTakeovers.keys()])
    await Promise.all([...ids].map((agentId) => this.stop(agentId)))
  }
}
