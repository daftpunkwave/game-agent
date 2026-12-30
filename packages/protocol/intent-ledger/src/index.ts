/**
 * Responsibilities: Track every command from issue to settlement so that an `accepted` receipt is never mistaken for a result.
 * Contracts: Settlement matches events to intents only by server-issued correlation id; unmatched events are reported as external.
 * Constraints: Never resends a command; overdue intents are reconciled by query only. Time comes from the injected Clock.
 */
import type { CommandReceipt, CommandStatus, GameIntent, JsonValue, RawGameEvent } from '@game-agent/contracts'
import { isJsonObject, isResourceOwnerLease } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import type { Clock } from '@game-agent/ports'

/** Lifecycle state of one intent. */
export type IntentState =
  | 'recorded'
  | 'sent'
  | 'accepted'
  | 'overdue'
  | 'succeeded'
  | 'failed'
  | 'rejected'
  | 'in-doubt'
  | 'unknown'

const TERMINAL_STATES: ReadonlySet<IntentState> = new Set(['succeeded', 'failed', 'rejected', 'unknown'])

/** Allowed transitions; anything else is a programming error. */
const TRANSITIONS: Readonly<Record<IntentState, readonly IntentState[]>> = {
  recorded: ['sent', 'rejected'],
  sent: ['accepted', 'succeeded', 'rejected', 'in-doubt'],
  accepted: ['succeeded', 'failed', 'overdue'],
  overdue: ['accepted', 'succeeded', 'failed', 'unknown', 'in-doubt'],
  'in-doubt': ['succeeded', 'failed', 'unknown'],
  succeeded: [],
  failed: [],
  rejected: [],
  unknown: [],
}

/** One intent and everything the ledger knows about it. */
export interface LedgerEntry {
  readonly intent: GameIntent
  state: IntentState
  correlationId?: string
  acceptedAt?: number
  /** Time after which an accepted intent is considered overdue. */
  deadline?: number
  outcome?: JsonValue
  reason?: string
  /** Group reserved at issue time, even if a later catalog changes. */
  readonly exclusiveGroup?: string
  /** Total pending query results, including cycles compacted out of history. */
  pendingChecks?: number
  readonly history: { state: IntentState; at: number }[]
}

/** Detached entries, with a count that survives terminal eviction and namespaces resumed ids. */
export interface LedgerCheckpoint {
  readonly entries: readonly LedgerEntry[]
  readonly recordedCount: number
}

/** Result of matching an inbound event against open intents. */
export type SettlementMatch =
  | { readonly kind: 'settled'; readonly entry: LedgerEntry }
  | { readonly kind: 'duplicate'; readonly entry: LedgerEntry }
  | { readonly kind: 'external' }

/** Timing policy for overdue detection. */
export interface LedgerOptions {
  readonly clock: Clock
  /** Minimum grace after the expected settle time. */
  readonly graceMs: number
  /** Additional grace as a fraction of the expected duration. */
  readonly graceRatio: number
  /** Deadline used when the game gives no expected settle time. */
  readonly defaultSettleMs: number
  /** Maximum retained terminal entries, oldest completion evicted first. */
  readonly terminalCapacity?: number
}

function validateEntry(entry: LedgerEntry, agentId?: string): void {
  const { intent, history, state, correlationId, deadline, acceptedAt, exclusiveGroup } = entry
  if (typeof intent?.intentId !== 'string' || !intent.intentId || typeof intent.agentId !== 'string'
      || (agentId !== undefined && agentId !== intent.agentId) || typeof intent.action !== 'string'
      || !isJsonObject(intent.args) || !Number.isFinite(intent.issuedAt) || typeof intent.idempotencyKey !== 'string'
      || (intent.dispatchFence !== undefined && (!isResourceOwnerLease(intent.dispatchFence) || intent.dispatchFence.agentId !== intent.agentId))
      || !['tree', 'decision', 'operator'].includes(intent.source)
      || !Array.isArray(history) || history[0]?.state !== 'recorded' || history.at(-1)?.state !== state
      || (exclusiveGroup !== undefined && typeof exclusiveGroup !== 'string')
      || (entry.pendingChecks !== undefined && (!Number.isSafeInteger(entry.pendingChecks) || entry.pendingChecks < 1))
      || (entry.reason !== undefined && typeof entry.reason !== 'string')) {
    throw new TypeError('Invalid ledger entry or agent identity')
  }
  let previous: IntentState | undefined
  for (const step of history) {
    if (!Number.isFinite(step.at) || !Object.hasOwn(TRANSITIONS, step.state)
        || (previous !== undefined && !TRANSITIONS[previous].includes(step.state))) throw new TypeError('Invalid ledger history')
    previous = step.state
  }
  if (history.some(step => step.state === 'accepted')
    ? typeof correlationId !== 'string' || !Number.isFinite(deadline) || !Number.isFinite(acceptedAt)
    : correlationId !== undefined || deadline !== undefined || acceptedAt !== undefined) {
    throw new TypeError('Invalid ledger settlement metadata')
  }
}

/** Keep the initial acceptance and the latest overdue/pending cycle, including in older snapshots. */
function compactPendingChecks(entry: LedgerEntry): void {
  const first = entry.history.findIndex(step => step.state === 'accepted')
  const latest = entry.history.findLastIndex(step => step.state === 'accepted')
  // Only an overdue -> accepted transition adds a subsequent acceptance.
  const cycles = (latest - first) / 2
  if (cycles === 0) return
  entry.pendingChecks ??= cycles
  if (cycles > 1) entry.history.splice(first + 1, (cycles - 1) * 2)
}

/** Command ledger for one agent or one shard of agents. */
export class IntentLedger {
  private readonly pending = new Map<string, LedgerEntry>()
  private readonly terminal = new Map<string, LedgerEntry>()
  private readonly preparing = new Set<LedgerEntry>()
  private readonly replayBlocked = new Set<LedgerEntry>()
  private readonly byCorrelation = new Map<string, string>()
  private readonly options: LedgerOptions
  private readonly terminalCapacity: number
  private recordedCount = 0
  private restoredCount = 0
  private changes = 0

  constructor(options: LedgerOptions) {
    this.options = options
    this.terminalCapacity = options.terminalCapacity ?? 1_000
    if (!Number.isSafeInteger(this.terminalCapacity) || this.terminalCapacity < 0) throw new RangeError('Invalid terminalCapacity')
  }

  /** Changes to the recoverable image since construction. Not an id or a cross-session sequence. */
  get revision(): number {
    return this.changes
  }

  /** Avoid replaying a prior idempotency key when an injected sequential source restarts. */
  scopedId(id: string): string {
    return this.restoredCount === 0 ? id : `resume-${this.restoredCount}:${id}`
  }

  /** A delivery without a trusted receipt or an open command from storage must not be replayed. */
  replayGuards(): Iterable<LedgerEntry> {
    return this.replayBlocked.values()
  }

  /** A reconnect discards tree handles, so protect every prior unsettled command just as restore does. */
  protectOpen(): void {
    for (const entry of this.pending.values()) this.replayBlocked.add(entry)
  }

  /** Capture write-ahead sends as uncertain deliveries if the process fails before seeing a receipt. */
  checkpoint(): LedgerCheckpoint {
    const entries = [...this.terminal.values(), ...this.pending.values()].map(entry => {
      const copy = structuredClone(entry)
      // A transport exception can contain connection details. Preserve uncertainty without its diagnostic.
      if (copy.history.some(step => step.state === 'in-doubt') && copy.state !== 'failed') delete copy.reason
      if (this.preparing.has(entry)) {
        copy.state = 'sent'
        copy.history.push({ state: 'sent', at: this.options.clock.now() })
      }
      return copy
    })
    return { entries, recordedCount: this.recordedCount }
  }

  /** Load a checkpoint once into an empty ledger. No restored intent is dispatched. */
  restore(checkpoint: LedgerCheckpoint, agentId?: string): void {
    if (this.recordedCount !== 0) throw new Error('Restore requires an empty ledger')
    const { entries, recordedCount } = structuredClone(checkpoint)
    if (!Array.isArray(entries) || !Number.isSafeInteger(recordedCount) || recordedCount < entries.length) {
      throw new TypeError('Invalid ledger checkpoint')
    }
    const ids = new Set<string>()
    const correlations = new Set<string>()
    for (const entry of entries) {
      validateEntry(entry, agentId)
      compactPendingChecks(entry)
      if (ids.has(entry.intent.intentId)) throw new TypeError('Duplicate checkpoint intent')
      ids.add(entry.intent.intentId)
      if (entry.correlationId !== undefined) {
        const key = JSON.stringify([entry.intent.agentId, entry.correlationId])
        if (correlations.has(key)) throw new TypeError('Duplicate checkpoint correlation')
        correlations.add(key)
      }
    }
    this.restoredCount = this.recordedCount = recordedCount
    this.changes++
    for (const entry of entries) {
      const { intentId } = entry.intent
      if (entry.correlationId !== undefined) this.byCorrelation.set(JSON.stringify([entry.intent.agentId, entry.correlationId]), intentId)
      if (TERMINAL_STATES.has(entry.state)) this.archive(entry)
      else this.pending.set(intentId, entry)
      if (entry.state === 'recorded') this.cancelUnsent(intentId, 'recovered before send')
      if (entry.state === 'sent') this.markInDoubt(intentId, 'recovered without receipt')
      if (!TERMINAL_STATES.has(entry.state)) this.replayBlocked.add(entry)
    }
  }

  /**
   * Register a new intent before it is sent.
   * @throws GameAgentError `DUPLICATE_INTENT` when the id is already known.
   */
  record(intent: GameIntent, exclusiveGroup?: string): LedgerEntry {
    if (this.get(intent.intentId) !== undefined) {
      throw new GameAgentError(`Intent ${intent.intentId} is already recorded`, 'DUPLICATE_INTENT')
    }
    const entry: LedgerEntry = {
      intent, state: 'recorded', history: [{ state: 'recorded', at: this.options.clock.now() }],
      ...(exclusiveGroup === undefined ? {} : { exclusiveGroup }),
    }
    this.pending.set(intent.intentId, entry)
    this.recordedCount += 1
    this.changes++
    return entry
  }

  /** Mark a recorded intent as sent only in the write-ahead image until the actual send boundary. */
  prepareSend(intentId: string): void {
    const entry = this.require(intentId)
    if (entry.state !== 'recorded') throw new Error('Only a recorded intent can be prepared')
    this.preparing.add(entry)
    this.changes++
  }

  /** Mark an intent as handed to the transport. */
  markSent(intentId: string): LedgerEntry {
    return this.transition(this.require(intentId), 'sent')
  }

  /** Close an intent that was recorded but never handed to the transport. */
  cancelUnsent(intentId: string, reason: string): LedgerEntry {
    const entry = this.transition(this.require(intentId), 'rejected')
    entry.reason = reason
    return entry
  }

  /**
   * Record that sending failed after the command may have left the process.
   * The intent becomes `in-doubt`: the game may or may not have executed it.
   */
  markInDoubt(intentId: string, reason: string): LedgerEntry {
    const entry = this.transition(this.require(intentId), 'in-doubt')
    this.replayBlocked.add(entry)
    entry.reason = reason
    return entry
  }

  /** Apply the immediate receipt returned by the transport. */
  applyReceipt(intentId: string, receipt: CommandReceipt): LedgerEntry {
    const entry = this.require(intentId)
    switch (receipt.kind) {
      case 'completed':
        this.transition(entry, 'succeeded')
        entry.outcome = receipt.outcome
        return entry
      case 'rejected':
        this.transition(entry, 'rejected')
        entry.reason = receipt.reason
        return entry
      case 'accepted': {
        const key = JSON.stringify([entry.intent.agentId, receipt.correlationId])
        if (entry.state === 'sent' && this.byCorrelation.has(key)) {
          return this.markInDoubt(intentId, 'receipt reused a retained correlation id')
        }
        this.transition(entry, 'accepted')
        const now = this.options.clock.now()
        entry.correlationId = receipt.correlationId
        entry.acceptedAt = now
        entry.deadline = this.deadlineFor(now, receipt.expectedSettleAt)
        this.byCorrelation.set(key, intentId)
        return entry
      }
    }
  }

  /**
   * Match an inbound event to the intent it settles.
   * Events without a correlation id, or with an unknown one, are external facts and settle nothing.
   */
  settleFromEvent(event: RawGameEvent): SettlementMatch {
    if (event.correlationId === undefined || event.settlement === undefined) return { kind: 'external' }
    const intentId = this.byCorrelation.get(JSON.stringify([event.agentId, event.correlationId]))
    if (intentId === undefined) return { kind: 'external' }
    const entry = this.require(intentId)
    if (TERMINAL_STATES.has(entry.state)) return { kind: 'duplicate', entry }
    this.transition(entry, event.settlement === 'succeeded' ? 'succeeded' : 'failed')
    if (event.settlement === 'succeeded') entry.outcome = event.fields
    else entry.reason = `settled as failed by event ${event.type}`
    return { kind: 'settled', entry }
  }

  /**
   * Move every accepted intent whose deadline has passed to `overdue`.
   * @returns the intents that now need a reconciliation query.
   */
  collectOverdue(): LedgerEntry[] {
    const now = this.options.clock.now()
    const overdue: LedgerEntry[] = []
    for (const entry of this.pending.values()) {
      if (entry.state === 'accepted' && entry.deadline !== undefined && now > entry.deadline) {
        overdue.push(this.transition(entry, 'overdue'))
      }
    }
    return overdue
  }

  /** Request early reconciliation when transport event continuity was lost. */
  markOverdue(intentId: string): LedgerEntry {
    return this.transition(this.require(intentId), 'overdue')
  }

  /** Apply the result of a reconciliation query for an overdue or in-doubt intent. */
  resolveReconciliation(intentId: string, status: CommandStatus): LedgerEntry {
    const entry = this.require(intentId)
    switch (status.kind) {
      case 'pending':
        if (entry.state !== 'overdue') return this.transition(entry, 'unknown')
        this.transition(entry, 'accepted')
        entry.pendingChecks = (entry.pendingChecks ?? 0) + 1
        compactPendingChecks(entry)
        entry.deadline = this.deadlineFor(this.options.clock.now(), status.expectedSettleAt)
        return entry
      case 'succeeded':
        this.transition(entry, 'succeeded')
        entry.outcome = status.outcome
        return entry
      case 'failed':
        this.transition(entry, 'failed')
        entry.reason = status.reason
        return entry
      case 'unknown':
        return this.transition(entry, 'unknown')
    }
  }

  /** Look up one intent. */
  get(intentId: string): LedgerEntry | undefined {
    return this.pending.get(intentId) ?? this.terminal.get(intentId)
  }

  /** Every intent that has not reached a terminal state. */
  open(): LedgerEntry[] {
    return [...this.pending.values()]
  }

  /** Whether an intent has reached a terminal state. */
  static isTerminal(state: IntentState): boolean {
    return TERMINAL_STATES.has(state)
  }

  private deadlineFor(now: number, expectedSettleAt: number | undefined): number {
    if (expectedSettleAt === undefined) return now + this.options.defaultSettleMs
    const expectedDuration = Math.max(0, expectedSettleAt - now)
    return expectedSettleAt + Math.max(this.options.graceMs, expectedDuration * this.options.graceRatio)
  }

  private require(intentId: string): LedgerEntry {
    const entry = this.get(intentId)
    if (entry === undefined) throw new GameAgentError(`Intent ${intentId} is not recorded`, 'UNKNOWN_INTENT')
    return entry
  }

  private transition(entry: LedgerEntry, next: IntentState): LedgerEntry {
    if (!TRANSITIONS[entry.state].includes(next)) {
      throw new GameAgentError(`Intent ${entry.intent.intentId} cannot move from ${entry.state} to ${next}`, 'ILLEGAL_TRANSITION')
    }
    entry.state = next
    this.changes++
    entry.history.push({ state: next, at: this.options.clock.now() })
    this.preparing.delete(entry)
    if (TERMINAL_STATES.has(next)) this.archive(entry)
    return entry
  }

  private archive(entry: LedgerEntry): void {
    this.replayBlocked.delete(entry)
    this.pending.delete(entry.intent.intentId)
    this.terminal.set(entry.intent.intentId, entry)
    if (this.terminal.size <= this.terminalCapacity) return
    const oldest = this.terminal.values().next().value!
    this.terminal.delete(oldest.intent.intentId)
    if (oldest.correlationId !== undefined) {
      const key = JSON.stringify([oldest.intent.agentId, oldest.correlationId])
      if (this.byCorrelation.get(key) === oldest.intent.intentId) this.byCorrelation.delete(key)
    }
  }
}
