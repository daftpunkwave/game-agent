/**
 * Responsibilities: Bind one standard Agent to game transport, visibility, behavior-tree ticks, and gated action dispatch.
 * Contracts: `step()` performs one cycle (poll, reconcile, observe, tick) and reports when it next needs to run.
 *   A bounded transport with pending events triggers another step; `settle()` awaits in-flight work for deterministic simulations.
 * Constraints: Cognition (tree and model) reads only cropped observations and inbox events. Commands are never retried; in-doubt intents fail their node and stay open for review.
 */
import { ConditionRegistry, TreeRunner, treeRunnerSignature, type DecisionSpec, type HandleStatus, type TreeDefinition, type TreeHost } from '@game-agent/behavior-tree'
import type { ActionFeedback, FencedResourceCoordinator, JsonObject, JsonValue, ProposalOrigin, ResourceCoordinator, ResourceOwnerLease, TransportAdapter } from '@game-agent/contracts'
import type { DecisionEngine, ModelUsage } from '@game-agent/decision'
import { GameAgentError } from '@game-agent/error'
import { ProposalHost, raceAbort, type ProposalSession } from '@game-agent/agent-loop/proposals'
import { EgressGateway, IngressGateway, QuotaLimiter, type JitterPolicy, type QuotaPolicy, type VisibilityPolicy } from '@game-agent/gateway'
import { EventInbox } from '@game-agent/inbox'
import { IntentLedger, type LedgerEntry, type LedgerOptions } from '@game-agent/intent-ledger'
import type { Clock, IdSource, Rng } from '@game-agent/ports'
import type { TraceSink } from '@game-agent/trace'
import { ActionHistory, type ActionProgress } from './action-feedback.ts'
import { DecisionBudget, type DecisionLimits } from './budget.ts'
import { RUNTIME_FORMAT, type CheckpointStore, type RuntimeCheckpoint } from './checkpoint.ts'
import { WorldState, type WorldPolicy } from './world.ts'
import { SocialMemory } from './social.ts'
import type { GoalBoard } from './goals.ts'

/** Everything needed to run one agent. */
export interface AgentRuntimeOptions {
  readonly agentId: string
  readonly transport: TransportAdapter
  readonly tree: TreeDefinition
  readonly visibility: VisibilityPolicy
  readonly quota: QuotaPolicy
  readonly jitter: JitterPolicy
  readonly clock: Clock
  readonly rng: Rng
  readonly ids: IdSource
  readonly delay: (milliseconds: number, signal?: AbortSignal) => Promise<void>
  readonly trace: TraceSink
  /** Absent when the agent runs rules only; decision nodes then fail. */
  readonly decision?: DecisionEngine
  readonly persona?: string
  readonly conditions?: ConditionRegistry
  readonly ledger?: Omit<LedgerOptions, 'clock'>
  readonly inbox?: { readonly capacity: number; readonly dedupeWindow: number }
  /** Number of recent inbox events given to each decision. */
  readonly recentEventLimit?: number
  /** Maximum recent action records supplied to a decision. Zero disables the window. */
  readonly recentActionLimit?: number
  /** Keep the last N closed model turns in a fresh, memory-only session. Omit to retain the complete log. */
  readonly retainedTurns?: number
  /** Refresh the observation (and blackboard mirror) on every step. */
  readonly observeEveryStep?: boolean
  readonly canDispatch?: () => boolean
  readonly isActive?: () => boolean
  readonly checkpoint?: CheckpointStore
  readonly world?: WorldPolicy
  readonly profile?: { readonly risk: string; readonly language: string; readonly messagesPerDay: number; readonly goals?: Readonly<Record<string, number>> }
  /** Actions explicitly designated by the game as messages against the persona's shared daily limit. */
  readonly messageActions?: readonly string[]
  readonly decisionBudget?: DecisionLimits
  readonly budgets?: readonly DecisionBudget[]
  readonly goals?: GoalBoard
  readonly socialCapacity?: number
  /** Optional shared coordinator for action costs claimed by multiple NPC runtimes. */
  readonly resourceCoordinator?: ResourceCoordinator
  /** Optional owner fence used when multiple hosts can control the same account. */
  readonly resourceOwner?: ResourceOwnerLease
}

/** Outcome of one step. */
export interface StepResult {
  readonly status: 'success' | 'failure' | 'running'
  readonly wakeAt?: number
}

/** Snapshot of the agent for monitors and operators. */
export interface AgentStatus {
  readonly agentId: string
  readonly connected: boolean
  readonly treeId: string
  readonly treeVersion: number
  readonly lastStep?: { readonly at: number; readonly status: StepResult['status'] }
  readonly nextWakeAt?: number
  readonly openIntents: number
  readonly inbox: { readonly size: number; readonly dropped: number; readonly lastCursor: number }
  readonly decisions: number
  readonly tokens: { readonly input: number; readonly output: number; readonly cachedInput: number }
}

/** A decision may send several commands. Only a handle that has sent none may restart. */
class PendingWork {
  readonly kind = 'pending'
  controller = new AbortController()
  committed = false

  onSending(): void {
    // Detach the transport's signal. An interruption can only cancel the remaining proposals.
    this.committed = true
    this.controller = new AbortController()
  }
}

type HandleRecord =
  | PendingWork
  | { readonly kind: 'action'; readonly progress: ActionProgress }
  | { readonly kind: 'decision'; readonly actions: ActionProgress[]; readonly rationale: string }
  | { readonly kind: 'done'; readonly status: Exclude<HandleStatus, { state: 'running' }> }

const DEFAULT_LEDGER = { graceMs: 30_000, graceRatio: 0.2, defaultSettleMs: 10 * 60_000 }
const DEFAULT_INBOX = { capacity: 1_000, dedupeWindow: 5_000 }

/** Game bindings for one Agent. A shard can share its Kernel across bindings. */
export class AgentRuntime {
  private session: ProposalSession | undefined
  private opening: { controller: AbortController; pending: Promise<void> } | undefined
  private closing: Promise<void> | undefined
  private readonly host: ProposalHost
  readonly ledger: IntentLedger
  readonly inbox: EventInbox
  private readonly options: AgentRuntimeOptions
  private readonly ingress: IngressGateway
  private readonly egress: EgressGateway
  private readonly runner: TreeRunner
  private readonly history: ActionHistory
  private readonly reconciling = new Set<LedgerEntry>()
  private readonly handles = new Map<string, HandleRecord>()
  private readonly inflight = new Set<Promise<void>>()
  private readonly wakeListeners = new Set<() => void>()
  private unsubscribe: (() => void) | undefined
  private readonly world: WorldState
  readonly social: SocialMemory
  private unsubscribeGoals: (() => void) | undefined
  private loaded = false
  private readonly localBudget: DecisionBudget
  private readonly budgets: readonly DecisionBudget[]
  private budgetWake: number | undefined
  private writes = Promise.resolve()
  private lastImage: string | undefined
  private initialized = false
  private transportClosed = false
  private sessionDisposed = false
  private hostDisposed = false
  private gap = false
  private requestedObservation = 0
  private appliedObservation = 0
  private lastStep: AgentStatus['lastStep']
  private nextWakeAt: number | undefined
  private decisionCount = 0
  private tickId = 0
  private readonly tokens = { input: 0, output: 0, cachedInput: 0 }
  private resourceOwnerLost = false

  constructor(options: AgentRuntimeOptions, private readonly sharedHost?: ProposalHost) {
    if (options.resourceOwner !== undefined) {
      if (options.transport.capabilities.supportsDispatchFence !== true) throw new GameAgentError('NPC runtime transport does not enforce dispatch fences', 'TAKEOVER_DISPATCH_FENCE_UNSUPPORTED')
      const coordinator = options.resourceCoordinator as Partial<FencedResourceCoordinator> | undefined
      if (coordinator?.renewOwner === undefined || coordinator.releaseOwner === undefined) throw new GameAgentError('Owner-fenced runtime requires a fenced resource coordinator', 'RESOURCE_OWNER_UNSUPPORTED')
    }
    this.options = options
    this.social = new SocialMemory(options.clock, options.socialCapacity)
    this.localBudget = new DecisionBudget(options.decisionBudget ?? {})
    this.budgets = [this.localBudget, ...(options.budgets ?? [])]
    this.history = new ActionHistory(options.recentActionLimit ?? 16)
    this.host = sharedHost ?? new ProposalHost()
    this.ledger = new IntentLedger({ clock: options.clock, ...(options.ledger ?? DEFAULT_LEDGER) })
    this.inbox = new EventInbox(options.inbox ?? DEFAULT_INBOX)
    this.ingress = new IngressGateway({ ledger: this.ledger, inbox: this.inbox, policy: options.visibility, trace: options.trace })
    const quota = options.profile && options.messageActions
      ? { ...options.quota, dailyGroups: [...(options.quota.dailyGroups ?? []),
          { actions: options.messageActions, limit: options.profile.messagesPerDay }] }
      : options.quota
    this.egress = new EgressGateway({
      transport: options.transport,
      ledger: this.ledger,
      quota: new QuotaLimiter(quota, options.clock),
      observation: () => this.world.observation(),
      authorize: (command, intentId) => this.permitted() && (options.goals?.authorize(command, intentId) ?? true),
      releaseAuthorization: (agentId, intentId) => options.goals?.release(agentId, intentId),
      ...(options.resourceCoordinator === undefined ? {} : { resourceCoordinator: options.resourceCoordinator }),
      ...(options.resourceOwner === undefined ? {} : { resourceOwner: options.resourceOwner }),
      ...(options.checkpoint === undefined ? {} : { beforeSend: () => this.save() }),
      clock: options.clock,
      rng: options.rng,
      ids: options.ids,
      jitter: options.jitter,
      delay: options.delay,
      trace: options.trace,
    })
    this.runner = new TreeRunner(options.tree, this.createHost(), options.conditions ?? ConditionRegistry.withBuiltins(), (leaf) => {
      options.trace.write({
        at: options.clock.now(),
        agentId: options.agentId,
        category: 'tick',
        name: `node.${leaf.status}`,
        tags: [],
        detail: { path: leaf.path, type: leaf.node.type, ...(leaf.node.name === undefined ? {} : { name: leaf.node.name }), ...(leaf.reason === undefined ? {} : { reason: leaf.reason }) },
      })
    })
    this.world = new WorldState(options.agentId, options.clock, this.runner.blackboard, options.world)
    if (options.profile) {
      this.blackboard.set('profile.risk', options.profile.risk)
      this.blackboard.set('profile.language', options.profile.language)
      this.blackboard.set('profile.messagesPerDay', options.profile.messagesPerDay)
      for (const [goal, weight] of Object.entries(options.profile.goals ?? {})) this.blackboard.set(`profile.goal.${goal}`, weight)
    }
  }

  /** Inspect public evidence without exposing write access to admission state. */
  get knowledge(): Pick<WorldState, 'inspect' | 'history' | 'observation'> {
    return this.world
  }

  get decisionUsage(): ReturnType<DecisionBudget['checkpoint']> {
    return this.localBudget.checkpoint()
  }

  private permitted(): boolean {
    return this.initialized && this.session !== undefined && !this.gap && !this.options.transport.exportEventCheckpoint?.().gap &&
      !this.resourceOwnerLost && (this.options.canDispatch?.() ?? true) && (this.options.isActive?.() ?? true)
  }

  private record(feedback: ActionFeedback): ActionProgress {
    if (this.options.resourceCoordinator !== undefined) this.track(this.egress.settleResources(feedback))
    const progress = this.history.record(feedback)
    const { goals, agentId, trace } = this.options
    for (const { status, ...detail } of goals?.record(agentId, feedback) ?? []) {
      trace.write({ at: feedback.at, agentId, category: 'tick', name: `goal.${status}`, tags: [], detail })
    }
    return progress
  }

  private refreshPlan(): JsonObject | undefined {
    const { agentId, profile, goals } = this.options
    if (!goals) return undefined
    const plan = goals.view(agentId, profile?.goals)
    this.blackboard.set('plan', structuredClone(plan))
    for (const goal of plan['goals'] as JsonObject[]) {
      const key = `goal.${String(goal['id'])}`
      this.blackboard.set(`${key}.state`, goal['state']!)
      this.blackboard.set(`${key}.progress`, goal['completed']!)
      this.blackboard.set(`${key}.weight`, goal['weight']!)
      if (goal['next']) this.blackboard.set(`${key}.next`, structuredClone(goal['next']))
      else this.blackboard.delete(`${key}.next`)
    }
    return plan
  }

  private get canQuery(): boolean {
    const transport = this.options.transport
    return transport.capabilities.canQueryCommand !== false && transport.queryCommand !== undefined
  }

  private restore(saved: RuntimeCheckpoint): void {
    const { agentId, visibility, transport } = this.options
    if (saved.format !== RUNTIME_FORMAT || saved.agentId !== agentId || saved.transport !== transport.name ||
        saved.visibility !== JSON.stringify(visibility)) throw new Error('Incompatible runtime checkpoint or visibility policy')
    // Restoring a transport can fail transiently. Do it before populating the local, single-load ledger.
    if (saved.events) {
      if (!transport.restoreEventCheckpoint) throw new Error('Transport cannot restore its event position')
      transport.restoreEventCheckpoint(saved.events)
      this.gap = saved.events.gap
    }
    this.ledger.restore(saved.ledger, agentId)
    this.inbox.restore(saved.inbox, agentId)
    this.egress.restoreQuota(saved.quota, agentId)
    this.localBudget.restore(saved.decisions)
    if (saved.runner) {
      if (saved.runner.treeId === this.runner.definition.id && saved.runner.treeVersion === this.runner.definition.version &&
          saved.runner.treeSignature === treeRunnerSignature(this.runner.definition)) this.runner.restore(saved.runner)
      else this.options.trace.write({ at: this.options.clock.now(), agentId, category: 'fault', name: 'tree.state-reset', tags: [], detail: {
        savedTreeId: saved.runner.treeId, savedTreeVersion: saved.runner.treeVersion,
        currentTreeId: this.runner.definition.id, currentTreeVersion: this.runner.definition.version,
      } })
    }
    this.world.restore(saved.memory, saved.memoryWatermarks)
    this.egress.restoreResourceCheckpoint(saved.resourceRecovery ?? [], agentId)
    if (saved.social) this.social.restore(saved.social)
    if (saved.goals) {
      if (!this.options.goals) throw new Error('Checkpoint requires its goal board')
      this.options.goals.restore(agentId, saved.goals, this.ledger)
    }
    for (const { origin: _origin, ...action } of saved.actions) this.history.record(action)
    for (const entry of this.ledger.open()) {
      if (entry.state === 'overdue' && this.canQuery) this.reconciling.add(entry)
      if (entry.state === 'in-doubt' && !saved.actions.some(action => action.intentId === entry.intent.intentId)) {
        this.record(this.ingress.commandFeedback(entry, 'transport'))
      }
    }
  }

  /** Always issue an explicit save, including the gate just before transport delivery. */
  async save(): Promise<void> {
    await this.persist(true)
  }

  /** Avoid copying the ledger and inbox on idle ticks. Equivalent callers await the same durable write. */
  private async persist(force = false): Promise<void> {
    const { agentId, transport, checkpoint, visibility } = this.options
    if (!checkpoint || !this.initialized) return
    const events = transport.exportEventCheckpoint?.()
    const state = {
      quota: this.egress.quotaCheckpoint(),
      memory: this.world.checkpoint(), memoryWatermarks: this.world.checkpointWatermarks(),
      runner: this.runner.checkpoint(),
      actions: this.recentActions, decisions: this.localBudget.checkpoint(),
      social: this.social.checkpoint(),
      resourceRecovery: this.egress.resourceCheckpoint(),
      ...(this.options.goals ? { goals: this.options.goals.checkpoint(agentId) } : {}),
      ...(events === undefined ? {} : { events: structuredClone(events) }),
    }
    const stamp = JSON.stringify([this.ledger.revision, this.inbox.lastCursor, this.inbox.size, state])
    if (!force && this.lastImage === stamp) return this.writes
    const snapshot: RuntimeCheckpoint = {
      format: RUNTIME_FORMAT, agentId, transport: transport.name, visibility: JSON.stringify(visibility),
      ledger: this.ledger.checkpoint(), inbox: this.inbox.checkpoint(), ...state,
    }
    const write = () => checkpoint.save(agentId, snapshot)
    const pending = this.writes.then(write, write)
    this.lastImage = stamp
    this.writes = pending
    try {
      await pending
    } catch (error) {
      if (this.writes === pending) this.lastImage = undefined
      throw error
    }
  }

  /** The sole session-backed Agent for this game connection, while connected. */
  get agent(): ProposalSession['agent'] | undefined {
    return this.session?.agent
  }

  /** Latest public evidence for recent rule actions and model proposals, including refusals. */
  get recentActions(): readonly ActionFeedback[] {
    return this.history.snapshot()
  }

  /** Blackboard shared by the tree; visible observation fields are mirrored as `<view>.<field>`. */
  get blackboard(): Map<string, JsonValue> {
    return this.runner.blackboard
  }

  /** Connect, load the action catalog, subscribe to events, and take the first observation. */
  async start(signal?: AbortSignal): Promise<void> {
    if (this.session || this.opening || this.closing) throw new Error(`Agent ${this.options.agentId} is already running or stopping`)
    signal?.throwIfAborted()
    if (this.options.canDispatch?.() === false) throw new Error('Agent no longer has control')
    const controller = new AbortController()
    const pending = this.connect(signal ? AbortSignal.any([controller.signal, signal]) : controller.signal)
    this.opening = { controller, pending }
    try {
      await pending
    } finally {
      this.opening = undefined
    }
  }

  private async connect(signal: AbortSignal): Promise<void> {
    const { transport, agentId, decision } = this.options
    const session = await this.host.open(agentId, decision?.model, this.options.retainedTurns)
    this.session = session
    this.transportClosed = false
    this.sessionDisposed = false
    this.hostDisposed = this.sharedHost !== undefined
    try {
      signal.throwIfAborted()
      await transport.connect(signal)
      signal.throwIfAborted()
      if (this.options.canDispatch?.() === false) throw new Error('Agent no longer has control')
      if (this.loaded) {
        this.world.reset('restart')
        this.ledger.protectOpen()
      }
      if (!this.loaded) {
        const saved = await this.options.checkpoint?.load(agentId)
        signal.throwIfAborted()
        if (saved !== undefined) this.restore(saved)
        this.loaded = true
      }
      this.egress.setCatalog(await transport.listActions(signal))
      await this.egress.restoreResources(agentId, this.ledger.open(), this.options.resourceOwner)
      signal.throwIfAborted()
      this.unsubscribeGoals = this.options.goals?.onChange(agentId, () => this.requestWake())
      this.unsubscribe = transport.subscribe((raw) => {
        if (session !== this.session || raw.agentId !== agentId) return
        const outcome = this.ingress.accept(raw)
        if (outcome.kind === 'stored') {
          this.world.invalidate(outcome.entry.event)
          this.social.observe(outcome.entry.event)
        }
        if (outcome.feedback !== undefined) this.record(outcome.feedback)
        if (outcome.kind === 'stored' || outcome.feedback !== undefined) this.requestWake()
      })
      await this.refreshObservation(signal)
      signal.throwIfAborted()
      this.refreshPlan()
      this.initialized = true
      this.options.trace.write({ at: this.options.clock.now(), agentId, category: 'tick', name: 'runtime.started', tags: [], detail: {} })
    } catch (error) {
      await this.disconnect()
      throw error
    }
  }

  /** Run one cycle: poll, reconcile overdue intents, observe, and tick the tree. */
  async step(signal?: AbortSignal): Promise<StepResult> {
    const session = this.session
    if (this.closing || !this.initialized || !session || !(this.options.canDispatch?.() ?? true)) return { status: 'failure' }
    if (!(this.options.isActive?.() ?? true)) {
      this.abortUnsentWork()
      if (this.options.checkpoint) await this.persist()
      return { status: 'failure' }
    }
    const { transport, agentId, clock, trace } = this.options
    try {
      await transport.poll?.(signal)
    } finally {
      if (session === this.session && transport.exportEventCheckpoint?.().gap && !this.gap) {
        this.gap = true
        trace.write({ at: clock.now(), agentId, category: 'fault', name: 'events.gap', tags: [], detail: { open: this.ledger.open().length } })
      }
    }
    if (session !== this.session) return { status: 'failure' }
    if (transport.hasPendingEvents?.()) this.requestWake()
    if (this.gap) {
      this.world.reset('gap')
      for (const entry of this.ledger.open()) {
        if (entry.state !== 'accepted') continue
        this.ledger.markOverdue(entry.intent.intentId)
        this.history.record(this.ingress.commandFeedback(entry, 'deadline'))
        if (this.canQuery) this.reconciling.add(entry)
      }
    }
    await this.reconcileOverdue(signal)
    await this.reconcileResourceOwner()
    await this.egress.reconcileResources()
    if (session !== this.session) return { status: 'failure' }
    if (this.gap || (this.options.observeEveryStep ?? true)) await this.refreshObservation(signal)
    if (session !== this.session) return { status: 'failure' }
    if (this.gap) {
      transport.acknowledgeEventGap?.()
      this.gap = false
    }
    if (!this.permitted()) {
      if (this.options.checkpoint && this.options.canDispatch?.() !== false) await this.persist()
      return { status: 'failure' }
    }
    this.budgetWake = undefined
    const expiry = this.world.expire()
    this.tickId++
    this.refreshPlan()
    const result = this.runner.tick()
    const now = this.options.clock.now()
    this.lastStep = { at: now, status: result.status }
    const next = Math.min(result.wakeAt ?? Infinity, expiry ?? Infinity, this.budgetWake ?? Infinity)
    this.nextWakeAt = Number.isFinite(next) ? next : undefined
    if (this.options.checkpoint) await this.persist()
    return { status: result.status, ...(this.nextWakeAt === undefined ? {} : { wakeAt: this.nextWakeAt }) }
  }

  private async reconcileResourceOwner(): Promise<void> {
    const owner = this.egress.currentResourceOwner
    const coordinator = this.options.resourceCoordinator as FencedResourceCoordinator | undefined
    if (owner === undefined || coordinator?.renewOwner === undefined) return
    const renewed = await coordinator.renewOwner(owner, this.options.clock.now())
    if (renewed === undefined) {
      this.resourceOwnerLost = true
      this.options.trace.write({ at: this.options.clock.now(), agentId: this.options.agentId, category: 'fault', name: 'resource.owner.lost', tags: [], detail: { ownerId: owner.ownerId, epoch: owner.epoch, fencingToken: owner.fencingToken } })
      return
    }
    this.egress.setResourceOwner(renewed)
  }

  /** Await every in-flight command and decision started so far. */
  async settle(): Promise<void> {
    while (this.inflight.size > 0) await Promise.all([...this.inflight])
    if (this.options.checkpoint) await this.persist()
  }

  /** Register a callback fired when new events or finished work make another step useful. */
  onWake(listener: () => void): () => void {
    this.wakeListeners.add(listener)
    return () => {
      this.wakeListeners.delete(listener)
    }
  }

  /** Swap in an edited tree without restarting the agent. */
  replaceTree(tree: TreeDefinition): void {
    this.runner.replaceTree(tree)
    this.nextWakeAt = undefined
  }

  /** Disconnect from the game. */
  async stop(): Promise<void> {
    if (this.closing) return this.closing
    const opening = this.opening
    if (opening) {
      opening.controller.abort()
      try {
        await opening.pending
      } catch (error) {
        if (error !== opening.controller.signal.reason) throw error
        return
      }
    }
    if (!this.session) return
    this.closing = this.disconnect()
    try {
      await this.closing
    } finally {
      this.closing = undefined
    }
  }

  private async disconnect(): Promise<void> {
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.unsubscribeGoals?.()
    this.unsubscribeGoals = undefined
    const session = this.session
    if (session === undefined) return

    let failure: unknown
    try {
      await this.settle()
    } catch (error) {
      failure = error
    }
    this.replaceTree(this.runner.definition)
    this.initialized = false
    if (!this.transportClosed) {
      try {
        await this.options.transport.close()
        this.transportClosed = true
      } catch (error) {
        failure ??= error
      }
    }
    if (this.transportClosed && !this.sessionDisposed) {
      try {
        await session.dispose()
        this.sessionDisposed = true
      } catch (error) {
        failure ??= error
      }
    }
    if (this.sessionDisposed) {
      this.history.detachSession()
      if (this.sharedHost === undefined) {
        try {
          await this.host.dispose()
          this.hostDisposed = true
        } catch (error) {
          failure ??= error
        }
      }
      if (this.hostDisposed) this.session = undefined
    }
    if (failure !== undefined) throw failure
  }

  /** Current status for monitors. */
  status(): AgentStatus {
    const definition = this.runner.definition
    return {
      agentId: this.options.agentId,
      connected: this.unsubscribe !== undefined,
      treeId: definition.id,
      treeVersion: definition.version,
      ...(this.lastStep === undefined ? {} : { lastStep: this.lastStep }),
      ...(this.nextWakeAt === undefined ? {} : { nextWakeAt: this.nextWakeAt }),
      openIntents: this.ledger.open().length,
      inbox: { size: this.inbox.size, dropped: this.inbox.dropped, lastCursor: this.inbox.lastCursor },
      decisions: this.decisionCount,
      tokens: { ...this.tokens },
    }
  }

  private createHost(): TreeHost {
    return {
      now: () => this.options.clock.now(),
      startAction: (action, args) => this.startAction(action, args),
      startDecision: (spec, path) => this.startDecision(spec, path),
      handleStatus: (handle) => this.handleStatus(handle),
      peekHandleStatus: (handle) => this.readHandleStatus(handle, false),
      interruptHandle: (handle, mode) => this.interruptHandle(handle, mode),
      onTask: (path, task, status) => this.options.trace.write({
        at: this.options.clock.now(),
        agentId: this.options.agentId,
        category: 'tick',
        name: `task.${status}`,
        tags: [],
        detail: { path, tickId: this.tickId, priority: task.priority, ...(task.name === undefined ? {} : { name: task.name }) },
      }),
      currentCursor: () => this.inbox.lastCursor,
      countEventsAfter: (cursor, eventType) => this.inbox.readAfter(cursor).filter((entry) => entry.event.type === eventType).length,
    }
  }

  private interruptHandle(handle: string, mode: 'suspend' | 'discard'): 'restart' | 'retain' {
    const record = this.handles.get(handle)
    if (record?.kind === 'pending') record.controller.abort()
    const restart = record?.kind === 'pending' && !record.committed
    if (restart || mode === 'discard') this.handles.delete(handle)
    return restart ? 'restart' : 'retain'
  }

  private abortUnsentWork(): void {
    for (const [handle, record] of this.handles) {
      if (record.kind !== 'pending') continue
      record.controller.abort(new Error('agent is outside its active schedule'))
      this.handles.delete(handle)
    }
  }

  private async dispatch(work: PendingWork, action: string, args: JsonObject, source: 'tree' | 'decision', origin?: ProposalOrigin): Promise<ActionProgress> {
    const link = origin === undefined ? {} : { origin }
    let receipt: ActionProgress | undefined
    const result = await this.egress.dispatch({ agentId: this.options.agentId, action, args, source }, work.controller.signal, entry => {
      receipt = this.record({ ...this.ingress.commandFeedback(entry, 'receipt'), ...link })
    }, work)
    if (result.kind === 'refused') {
      receipt = this.record({
        action, source, ...link, at: this.options.clock.now(), state: 'refused', via: 'gateway', code: result.code,
        ...(result.intentId === undefined ? {} : { intentId: result.intentId }),
      })
    } else if (result.kind === 'in-doubt') {
      receipt = this.record({ ...this.ingress.commandFeedback(result.entry, 'transport'), ...link })
    }
    if (!receipt) throw new Error('Missing game command receipt')
    if (this.options.checkpoint && receipt.current.intentId) await this.save()
    return receipt
  }

  private startAction(action: string, args: JsonObject): string {
    const handle = this.options.ids.next('handle')
    const work = new PendingWork()
    this.handles.set(handle, work)
    this.track(
      this.dispatch(work, action, args, 'tree').then((progress) => {
        if (this.handles.get(handle) === work) this.handles.set(handle, { kind: 'action', progress })
      }).catch((error: unknown) => {
        if (this.handles.get(handle) === work) this.finish(handle, { state: 'failed', reason: 'action dispatch failed' })
        throw error
      }),
    )
    return handle
  }

  private startDecision(spec: DecisionSpec, path: string): string {
    const handle = this.options.ids.next('handle')
    const engine = this.options.decision
    const session = this.session
    if (!engine || !session) {
      this.handles.set(handle, { kind: 'done', status: { state: 'failed', reason: 'no model is configured for decision nodes' } })
      return handle
    }
    const at = this.options.clock.now()
    const hold = DecisionBudget.acquire(this.budgets, path, at)
    if ('blocked' in hold) {
      if (hold.wakeAt !== undefined) this.budgetWake = Math.min(this.budgetWake ?? Infinity, hold.wakeAt)
      this.options.trace.write({ at, agentId: this.options.agentId, category: 'decision', name: 'decision.limited', tags: [],
        detail: { path, reason: hold.blocked } })
      this.handles.set(handle, { kind: 'done', status: { state: 'failed', reason: `decision budget: ${hold.blocked}` } })
      return handle
    }
    const work = new PendingWork()
    this.handles.set(handle, work)
    this.track(this.runDecision(handle, spec, work, hold, engine, session).finally(() => hold.release()).catch((error: unknown) => {
      if (this.handles.get(handle) === work) this.finish(handle, { state: 'failed', reason: error instanceof Error ? error.message : String(error) })
      if (!work.controller.signal.aborted) throw error
    }))
    return handle
  }

  private async runDecision(handle: string, spec: DecisionSpec, work: PendingWork,
    hold: { release(usage?: ModelUsage): void }, engine: DecisionEngine, session: ProposalSession): Promise<void> {
    const { signal } = work.controller
    // Persist the local admission before contacting a paid provider. A crash cannot refund the request.
    if (this.options.checkpoint && this.options.decisionBudget) await this.persist()
    // Concurrent decisions normally share the snapshot used for admission on this tick.
    if (this.options.observeEveryStep === false) await this.refreshObservation(signal)
    signal.throwIfAborted()
    const allowed = new Set(spec.tools)
    const limit = this.options.recentEventLimit ?? 20
    const recent = this.inbox.readAfter(Math.max(0, this.inbox.lastCursor - limit)).map((entry) => entry.event)
    const observation = this.world.observation()
    const history = this.world.history()
    const cognition = this.social.context()
    const plan = this.refreshPlan()
    if (plan) cognition['plan'] = plan
    if (history.length) cognition['historicalFacts'] = history
    if (this.options.profile) cognition['profile'] = { ...this.options.profile }
    if (!this.permitted()) throw new Error('Agent does not own this turn')
    const startedAt = this.options.clock.now()
    const result = await engine.decideIn(session, {
      agentId: this.options.agentId,
      purpose: spec.purpose,
      ...(this.options.persona === undefined ? {} : { persona: this.options.persona }),
      observation,
      ...(Object.keys(cognition).length ? { cognition } : {}),
      recentEvents: recent,
      recentActions: this.recentActions,
      tools: this.egress.actions().filter((action) => allowed.has(action.name)).map(action => ({
        ...action, availability: this.egress.availability(this.options.agentId, action.name),
      })),
      maxProposals: spec.maxProposals,
      timeoutMs: spec.timeoutMs,
    }, signal)
    hold.release(result.kind === 'failed' ? undefined : result.usage)
    signal.throwIfAborted()
    this.decisionCount += 1
    if (result.kind !== 'failed' && result.usage !== undefined) {
      this.tokens.input += result.usage.inputTokens
      this.tokens.output += result.usage.outputTokens
      this.tokens.cachedInput += result.usage.cachedInputTokens
    }
    this.options.trace.write({
      at: this.options.clock.now(),
      agentId: this.options.agentId,
      category: 'decision',
      name: `decision.${result.kind}`,
      tags: [],
      detail: {
        purpose: spec.purpose,
        durationMs: Math.max(0, this.options.clock.now() - startedAt),
        ...(result.kind === 'failed' ? { reason: result.reason } : { rationale: result.rationale, rejected: result.rejected.map((item) => `${item.action}: ${item.reason}`) }),
        ...(result.kind === 'proposed' ? { proposals: result.proposals.map((item) => item.action) } : {}),
        ...(result.kind !== 'failed' && result.usage !== undefined ? { inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, cachedInputTokens: result.usage.cachedInputTokens } : {}),
      },
    })
    if (result.kind === 'failed') {
      this.finish(handle, { state: 'failed', reason: result.reason })
      return
    }
    for (const { action, origin, code } of result.rejected) {
      this.history.record({
        action, source: 'decision', state: 'refused', via: 'validation', at: this.options.clock.now(),
        ...(origin === undefined ? {} : { origin }), ...(code === undefined ? {} : { code }),
      })
    }
    if (result.kind === 'abstained') {
      this.finish(handle, { state: 'failed', reason: `abstained: ${result.rationale}` })
      return
    }
    const actions: ActionProgress[] = []
    for (const proposal of result.proposals) {
      // The gateway records each cancelled proposal without sending it or charging quota.
      actions.push(await this.dispatch(work, proposal.action, proposal.args, 'decision', proposal.origin))
    }
    if (this.handles.get(handle) === work) this.handles.set(handle, { kind: 'decision', actions, rationale: result.rationale })
  }

  private handleStatus(handle: string): HandleStatus {
    return this.readHandleStatus(handle, true)
  }

  private readHandleStatus(handle: string, consume: boolean): HandleStatus {
    const record = this.handles.get(handle)
    if (record === undefined) return { state: 'failed', reason: `unknown handle ${handle}` }
    if (record.kind === 'pending') return { state: 'running' }
    if (record.kind === 'done') {
      if (consume) this.handles.delete(handle)
      return record.status
    }
    const results = record.kind === 'action' ? [record.progress.current] : record.actions.map(item => item.current)
    if (results.some(item => item.state === 'accepted' || (item.state === 'overdue' && this.canQuery))) {
      return { state: 'running' }
    }
    if (consume) this.handles.delete(handle)
    if (record.kind === 'action') {
      const { state, fields, code } = record.progress.current
      if (state === 'succeeded') return { state: 'succeeded', ...(fields === undefined ? {} : { output: structuredClone(fields) }) }
      const reason = typeof fields?.['reason'] === 'string' ? fields['reason'] : code
      return { state: 'failed', reason: reason === undefined ? state : `${state}: ${reason}` }
    }
    const succeeded = results.filter(item => item.state === 'succeeded').length
    if (succeeded === 0) return { state: 'failed', reason: results.map(item => item.code ?? item.state).join(', ') }
    return { state: 'succeeded', output: {
      rationale: record.rationale, succeeded,
      dispatched: results.filter(item => item.state !== 'refused' && item.state !== 'in-doubt').length,
      proposals: results.map(item => item.action),
      results: structuredClone(results),
    } }
  }

  private async reconcileOverdue(signal?: AbortSignal): Promise<void> {
    const session = this.session
    const query = this.canQuery ? this.options.transport.queryCommand : undefined
    for (const entry of this.ledger.collectOverdue()) {
      this.history.record(this.ingress.commandFeedback(entry, 'deadline'))
      if (query !== undefined) this.reconciling.add(entry)
    }
    if (query === undefined) return
    const errors: unknown[] = []
    for (const entry of this.reconciling) {
      if (entry.state !== 'overdue' || entry.correlationId === undefined) {
        this.reconciling.delete(entry)
        continue
      }
      signal?.throwIfAborted()
      let status
      try {
        status = await query.call(this.options.transport, entry.correlationId, signal)
      } catch (error) {
        if (session !== this.session) return
        signal?.throwIfAborted()
        errors.push(error)
        continue
      }
      if (session !== this.session) return
      this.reconciling.delete(entry)
      // A pushed result may have settled the intent while the query was in flight.
      if (entry.state !== 'overdue') continue
      // A lost server record cannot prove a paid command failed. Preserve the correlation for a late push.
      const unresolvedCost = status.kind === 'unknown' &&
        this.egress.actions().find(action => action.name === entry.intent.action)?.consumesResources !== false
      if (unresolvedCost) this.ledger.markInDoubt(entry.intent.intentId, 'The game could not confirm a resource-consuming action')
      else this.ledger.resolveReconciliation(entry.intent.intentId, status)
      this.record(this.ingress.commandFeedback(entry, 'query'))
      this.options.trace.write({
        at: this.options.clock.now(),
        agentId: this.options.agentId,
        category: 'intent',
        name: 'intent.reconciled',
        tags: [],
        detail: { intentId: entry.intent.intentId, state: entry.state, queried: true },
      })
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'Command status queries failed')
  }

  private async refreshObservation(signal?: AbortSignal): Promise<void> {
    const session = this.session
    const request = ++this.requestedObservation
    const read = this.options.transport.snapshot(this.options.agentId, signal)
    const snapshot = await (signal === undefined ? read : raceAbort(read, signal))
    signal?.throwIfAborted()
    // An older read must not restore stale admission or dispatch conditions.
    if (session !== this.session || request < this.appliedObservation) return
    const observed = this.ingress.observe(snapshot)
    this.appliedObservation = request
    if (snapshot.mode !== 'patch') {
      this.world.apply(observed, snapshot)
      return
    }
    const removed = [...(snapshot.removed ?? [])]
    for (const [view, fields] of Object.entries(snapshot.views)) {
      for (const field of this.ingress.visibleRoots(view, fields)) {
        if (!Object.hasOwn(observed.views[view] ?? {}, field)) removed.push({ view, field })
      }
    }
    this.world.apply(observed, { mode: 'patch', removed }, merged => this.ingress.retainVisible(merged))
  }

  private finish(handle: string, status: Exclude<HandleStatus, { state: 'running' }>): void {
    this.handles.set(handle, { kind: 'done', status })
    this.requestWake()
  }

  private track(work: Promise<void>): void {
    const tracked = work
      .catch((error: unknown) => {
        this.options.trace.write({
          at: this.options.clock.now(),
          agentId: this.options.agentId,
          category: 'fault',
          name: 'runtime.unhandled',
          tags: [],
          detail: { message: error instanceof Error ? error.message : String(error) },
        })
      })
      .finally(() => {
        this.inflight.delete(tracked)
        this.requestWake()
      })
    this.inflight.add(tracked)
  }

  private requestWake(): void {
    for (const listener of this.wakeListeners) listener()
  }
}
