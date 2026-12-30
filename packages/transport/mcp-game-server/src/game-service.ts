/**
 * Responsibilities: Define the port a game server implements to be served over MCP: per-account actions, commands, snapshots, events after a cursor, and command status.
 * Contracts: Receipts, events, and statuses use the same vocabulary as the game-agent MCP transport (`docs/architecture.md`, section 2). Event cursors are opaque JSON values chosen by the service; the same cursor must return the same events until they are dropped.
 * Constraints: SDK-free and protocol-free, so a game can implement it without knowing MCP and the binding can be replaced by another access protocol.
 */
import type { ActionSpec, CommandStatus, JsonObject, JsonValue, RawGameEvent, RawSnapshot, ResourceOwnerLease } from '@game-agent/contracts'

/** Immediate answer to a command, in the receipt convention agents expect. */
export type GameServiceReceipt =
  | { readonly receipt: 'completed'; readonly outcome: JsonValue }
  | { readonly receipt: 'accepted'; readonly correlationId: string; readonly expectedSettleAt?: number }
  | { readonly receipt: 'rejected'; readonly reason: string }

/** An event as reported to the account that sees it; the binding adds the account id. */
export type GameServiceEvent = Omit<RawGameEvent, 'agentId'>

/** Legacy full view map, explicit full snapshot, or field patch. */
export type GameServiceSnapshot =
  | RawSnapshot['views']
  | { readonly mode: 'full'; readonly views: RawSnapshot['views'] }
  | { readonly mode: 'patch'; readonly views: RawSnapshot['views']; readonly removed?: NonNullable<RawSnapshot['removed']> }

/** One page of events after a cursor. */
export interface GameServiceEventPage {
  readonly events: readonly GameServiceEvent[]
  /** Cursor the client sends with its next read. */
  readonly cursor: JsonValue
  /** Whether more events follow this page. */
  readonly hasMore: boolean
  /** Whether events between the given cursor and this page were lost. */
  readonly gap: boolean
}

/** A game as seen by the accounts it serves. Every method receives an account id the caller has already authenticated. */
export interface GameService {
  /** Actions the account can take; names must not collide with the reserved tool names of the binding. */
  actions(accountId: string): readonly ActionSpec[] | Promise<readonly ActionSpec[]>
  /** Run one command. When `idempotencyKey` repeats, return the first receipt and execute nothing. */
  execute(accountId: string, action: string, args: JsonObject, idempotencyKey: string | undefined, dispatchFence?: ResourceOwnerLease): GameServiceReceipt | Promise<GameServiceReceipt>
  /** Screens the account's player can see, keyed by view name. */
  snapshot(accountId: string): GameServiceSnapshot | Promise<GameServiceSnapshot>
  readEvents(accountId: string, cursor: JsonValue, limit: number): GameServiceEventPage | Promise<GameServiceEventPage>
  commandStatus(accountId: string, correlationId: string): CommandStatus | Promise<CommandStatus>
}
