/**
 * Responsibilities: Run the simulated game world for every account in the directory: execute commands, keep idempotent receipts, settle work, raise raids and scripted chat, and record each account's events.
 * Contracts: Commands answer with the receipt convention of the game-agent MCP transport (`completed`, `accepted` with a correlation id and expected settle time, or `rejected` with a reason). A repeated idempotency key returns the first receipt and executes nothing. Every read and command first processes what is due, so lazily driven and eagerly driven worlds evolve identically. Correlation ids are only visible to the account that owns them.
 * Constraints: Time comes only from the injected `GameClock` and randomness only from the injected `Rng`, so equal seeds and equal command sequences evolve equally. Player-authored chat is reported only in `playerText`, never copied into event fields.
 */
import type { ActionSpec, CommandStatus, JsonObject, JsonValue } from '@game-agent/contracts'
import { validateJson } from '@game-agent/contracts'
import { GameAgentError } from '@game-agent/error'
import { compareCodeUnits } from '@game-agent/kit'
import type { Rng } from '@game-agent/ports'
import { validateAccountDirectory, type AccountProfile } from './accounts.ts'
import type { GameClock } from './clock.ts'
import { EventLog, type GameEventPage, type GameEventRecord } from './event-log.ts'
import { executeCommand, type CommandContext } from './commands.ts'
import { processHappening } from './happenings.ts'
import { gameActions, type GameRules } from './rules.ts'
import { HappeningQueue } from './scheduled.ts'
import { createAccountState, hiddenView, visibleViews, type AccountState } from './state.ts'

/** Receipt of one command, already in the transport convention. */
export type GameReceipt =
  | { readonly receipt: 'completed'; readonly outcome: JsonValue }
  | { readonly receipt: 'accepted'; readonly correlationId: string; readonly expectedSettleAt: number }
  | { readonly receipt: 'rejected'; readonly reason: string }

/** Settings of one world. */
export interface GameWorldOptions {
  readonly clock: GameClock
  readonly rng: Rng
  readonly rules: GameRules
  readonly accounts: readonly AccountProfile[]
  /** Events kept per account; older ones are dropped and reported as a gap. */
  readonly eventRetention?: number
  /** Idempotent receipts kept per account. */
  readonly receiptRetention?: number
  /** Settled command statuses kept per account. */
  readonly statusRetention?: number
}

const DEFAULT_EVENT_RETENTION = 1_000
const DEFAULT_RECEIPT_RETENTION = 1_000
const DEFAULT_STATUS_RETENTION = 1_000

/** Insertion-ordered map that forgets its oldest entries beyond a limit. */
class BoundedMap<V> {
  private readonly items = new Map<string, V>()
  private readonly limit: number
  constructor(limit: number) {
    this.limit = Math.max(1, Math.floor(limit))
  }
  get(key: string): V | undefined {
    return this.items.get(key)
  }
  set(key: string, value: V): void {
    this.items.delete(key)
    this.items.set(key, value)
    while (this.items.size > this.limit) this.items.delete(this.items.keys().next().value as string)
  }
}

interface AccountRecord {
  readonly state: AccountState
  readonly events: EventLog
  readonly receipts: BoundedMap<GameReceipt>
  readonly statuses: BoundedMap<CommandStatus>
}

/** The whole simulated game. */
export class GameWorld {
  readonly rules: GameRules
  private readonly catalog: readonly ActionSpec[]
  private readonly clock: GameClock
  private readonly rng: Rng
  private readonly accounts = new Map<string, AccountRecord>()
  private readonly queue = new HappeningQueue()
  private sequence = 0
  private idNamespace: string | undefined

  /** @throws GameAgentError `SIM_ACCOUNTS_INVALID` when the account directory has problems. */
  constructor(options: GameWorldOptions) {
    const problems = validateAccountDirectory(options.accounts)
    if (problems.length > 0) throw new GameAgentError(`invalid account directory: ${problems.join('; ')}`, 'SIM_ACCOUNTS_INVALID')
    this.rules = options.rules
    this.catalog = gameActions(options.rules)
    this.clock = options.clock
    this.rng = options.rng
    for (const profile of options.accounts) {
      this.accounts.set(profile.accountId, {
        state: createAccountState(profile),
        events: new EventLog(options.eventRetention ?? DEFAULT_EVENT_RETENTION),
        receipts: new BoundedMap(options.receiptRetention ?? DEFAULT_RECEIPT_RETENTION),
        statuses: new BoundedMap(options.statusRetention ?? DEFAULT_STATUS_RETENTION),
      })
    }
    const now = this.clock.now()
    if (this.rules.raid.meanIntervalMs > 0) for (const accountId of this.accounts.keys()) this.queue.push(now + this.randomInterval(this.rules.raid.meanIntervalMs), { kind: 'raid-announce', accountId })
    if (this.rules.ambientChatIntervalMs > 0) for (const channel of this.channels()) this.queue.push(now + this.randomInterval(this.rules.ambientChatIntervalMs), { kind: 'ambient-chat', channel })
  }

  /** Ids of every account, in directory order. */
  accountIds(): string[] {
    return [...this.accounts.keys()]
  }

  /** Directory entry of one account. */
  profile(accountId: string): AccountProfile | undefined {
    return this.accounts.get(accountId)?.state.profile
  }

  /** Actions every account can take. */
  actions(): readonly ActionSpec[] {
    return this.catalog
  }

  /** Prefix generated command and event ids when an outer service owns a generation. */
  setIdNamespace(namespace: string): void {
    if (!namespace.trim() || namespace.includes(':')) throw new TypeError('Invalid id namespace')
    if (this.idNamespace !== undefined && this.idNamespace !== namespace) throw new Error('Game world already belongs to another id namespace')
    this.idNamespace = namespace
  }

  /** Game time of the next scheduled happening, for callers that wake the world on time. */
  nextDueAt(): number | undefined {
    return this.queue.peekTime()
  }

  /** Process every happening due at the current game time. */
  advance(): void {
    const now = this.clock.now()
    for (let due = this.queue.popDue(now); due !== undefined; due = this.queue.popDue(now)) {
      processHappening(due.happening, due.at, this.context())
    }
  }

  /**
   * Execute one command for an account.
   * @param idempotencyKey - when present, a repeated key returns the first receipt and executes nothing.
   * @throws GameAgentError `SIM_UNKNOWN_ACCOUNT` when the account is not in the directory.
   */
  execute(accountId: string, action: string, args: JsonObject, idempotencyKey?: string): GameReceipt {
    const record = this.require(accountId)
    this.advance()
    if (idempotencyKey !== undefined) {
      const previous = record.receipts.get(idempotencyKey)
      if (previous !== undefined) return previous
    }
    const receipt = this.validateAndExecute(record, action, args)
    if (idempotencyKey !== undefined) record.receipts.set(idempotencyKey, receipt)
    return receipt
  }

  /**
   * Screens the account's player can see; `includeHidden` adds the `intel` view with values a player cannot see.
   * @throws GameAgentError `SIM_UNKNOWN_ACCOUNT` for an unknown account.
   */
  snapshot(accountId: string, includeHidden = false): { readonly gameTime: number; readonly views: Record<string, JsonObject> } {
    const record = this.require(accountId)
    this.advance()
    const now = this.clock.now()
    const views: Record<string, JsonObject> = { clock: { gameTime: now }, ...visibleViews(record.state, this.rules, now) }
    if (includeHidden) views['intel'] = hiddenView(record.state, this.rules)
    return { gameTime: now, views }
  }

  /**
   * Events of one account after a cursor.
   * @throws GameAgentError `SIM_UNKNOWN_ACCOUNT` for an unknown account.
   */
  readEvents(accountId: string, cursor: number | null, limit: number): GameEventPage {
    const record = this.require(accountId)
    this.advance()
    return record.events.read(cursor, limit)
  }

  /**
   * Status of a command the account issued; correlation ids of other accounts read as `unknown`.
   * @throws GameAgentError `SIM_UNKNOWN_ACCOUNT` for an unknown account.
   */
  commandStatus(accountId: string, correlationId: string): CommandStatus {
    const record = this.require(accountId)
    this.advance()
    const settled = record.statuses.get(correlationId)
    if (settled !== undefined) return settled
    const pending = record.state.pending.get(correlationId)
    if (pending === undefined) return { kind: 'unknown' }
    return { kind: 'pending', expectedSettleAt: this.expectedSettleAt(pending.completeAt) }
  }

  private validateAndExecute(record: AccountRecord, action: string, args: JsonObject): GameReceipt {
    const spec = this.catalog.find((item) => item.name === action)
    if (spec === undefined) return { receipt: 'rejected', reason: `unknown action ${action}` }
    const violations = validateJson(spec.parameters, args)
    if (violations.length > 0) return { receipt: 'rejected', reason: `invalid arguments: ${violations.map((item) => `${item.path} ${item.message}`).join('; ')}` }
    const result = executeCommand(record.state, action, args, this.context())
    switch (result.kind) {
      case 'completed':
        return { receipt: 'completed', outcome: result.outcome }
      case 'rejected':
        return { receipt: 'rejected', reason: result.reason }
      case 'accepted':
        this.queue.push(result.completeAt, { kind: 'settle', accountId: record.state.profile.accountId, correlationId: result.correlationId })
        return { receipt: 'accepted', correlationId: result.correlationId, expectedSettleAt: this.expectedSettleAt(result.completeAt) }
    }
  }

  /**
   * Receipts and statuses report settle times on the base clock, the time axis agents share, so an agent that
   * does not know the game runs faster still computes correct deadlines. A paused clock has no estimate, so the
   * current base time is reported and agents fall back to querying the status.
   */
  private expectedSettleAt(gameTime: number): number {
    return this.clock.toBaseTime(gameTime) ?? this.clock.baseNow()
  }

  private context(): CommandContext {
    return {
      rules: this.rules,
      rng: this.rng,
      now: () => this.clock.now(),
      nextId: (prefix) => this.nextId(prefix),
      account: (accountId) => this.accounts.get(accountId)?.state,
      accountsInChannel: (channel, speaker) => this.accountsInChannel(channel, speaker),
      emit: (accountId, event) => this.emit(accountId, event),
      settled: (accountId, correlationId, status) => this.accounts.get(accountId)?.statuses.set(correlationId, status),
      schedule: (at, happening) => this.queue.push(at, happening),
      randomInterval: (mean) => this.randomInterval(mean),
      channels: () => this.channels(),
    }
  }

  /** `occurredAt` is reported on the base clock like every protocol time; the in-game moment is kept in `fields.gameTime`. */
  private emit(accountId: string, event: Omit<GameEventRecord, 'eventId' | 'occurredAt'> & { readonly at: number }): void {
    const record = this.accounts.get(accountId)
    if (record === undefined) return
    const { at, ...rest } = event
    record.events.append({ ...rest, eventId: this.nextId('evt'), occurredAt: this.clock.toPastBaseTime(at), fields: { ...rest.fields, gameTime: at } })
  }

  /** Accounts that receive a message in `channel` from `speaker`: everyone for `world`, alliance members for `alliance`. */
  private accountsInChannel(channel: string, speaker: string | undefined): string[] {
    const speakerAlliance = speaker === undefined ? undefined : this.accounts.get(speaker)?.state.profile.alliance
    const ids: string[] = []
    for (const [accountId, record] of this.accounts) {
      if (accountId === speaker) continue
      if (channel === 'world') ids.push(accountId)
      else if (channel.startsWith('alliance:') ? record.state.profile.alliance === channel.slice('alliance:'.length) : speakerAlliance !== undefined && record.state.profile.alliance === speakerAlliance) ids.push(accountId)
    }
    return ids
  }

  /** Scripted chat channels: the world channel and one per alliance. */
  private channels(): string[] {
    const alliances = new Set<string>()
    for (const record of this.accounts.values()) if (record.state.profile.alliance !== undefined) alliances.add(record.state.profile.alliance)
    return ['world', ...[...alliances].sort(compareCodeUnits).map((name) => `alliance:${name}`)]
  }

  /** Exponentially distributed interval with the given mean, at least one millisecond. */
  private randomInterval(mean: number): number {
    return Math.max(1, Math.round(-Math.log(1 - this.rng.next()) * mean))
  }

  private nextId(prefix: string): string {
    this.sequence += 1
    const id = `${prefix}-${this.sequence}`
    return this.idNamespace === undefined ? id : `${this.idNamespace}:${id}`
  }

  private require(accountId: string): AccountRecord {
    const record = this.accounts.get(accountId)
    if (record === undefined) throw new GameAgentError(`account ${accountId} is not in the directory`, 'SIM_UNKNOWN_ACCOUNT')
    return record
  }
}

export type { GameEventPage, GameEventRecord }
