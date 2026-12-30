/**
 * Responsibilities: Execute one validated command against an account's state: gather, upgrade, train, raise a shield, or chat.
 * Contracts: Returns `completed` with an outcome, `accepted` with a correlation id and game completion time (the world schedules the settlement), or `rejected` with a reason that names what is missing. A rejected command changes nothing.
 * Constraints: Arguments have already passed the action schema. Time, ids, randomness, and event delivery come from the `CommandContext`.
 */
import type { JsonObject, JsonValue, CommandStatus } from '@game-agent/contracts'
import type { Rng } from '@game-agent/ports'
import type { GameEventRecord } from './event-log.ts'
import type { BuildingKind, ChatChannel, GameRules, ResourceKind } from './rules.ts'
import type { Happening } from './scheduled.ts'
import { pay, shortfall, upgradeCost, type AccountState } from './state.ts'

/** What commands and happenings may use from the world. */
export interface CommandContext {
  readonly rules: GameRules
  readonly rng: Rng
  /** Current game time. */
  now(): number
  nextId(prefix: string): string
  account(accountId: string): AccountState | undefined
  /** Accounts that receive a message in a channel, excluding the speaker. */
  accountsInChannel(channel: string, speaker: string | undefined): string[]
  /** Record an event for one account; `at` is game time. */
  emit(accountId: string, event: Omit<GameEventRecord, 'eventId' | 'occurredAt'> & { readonly at: number }): void
  /** Remember the final status of a command for status queries. */
  settled(accountId: string, correlationId: string, status: CommandStatus): void
  schedule(at: number, happening: Happening): void
  randomInterval(mean: number): number
  channels(): string[]
}

/** Outcome of one command before it becomes a receipt. */
export type CommandResult =
  | { readonly kind: 'completed'; readonly outcome: JsonValue }
  | { readonly kind: 'accepted'; readonly correlationId: string; readonly completeAt: number }
  | { readonly kind: 'rejected'; readonly reason: string }

function gather(state: AccountState, resource: ResourceKind, rules: GameRules): CommandResult {
  const booster = Object.entries(rules.buildings).find(([, rule]) => rule.boosts === resource)?.[0] as BuildingKind | undefined
  const gained = rules.gatherBase + (booster === undefined ? 0 : (state.buildings[booster] - 1) * 10)
  state.resources[resource] += gained
  return { kind: 'completed', outcome: { resource, gained, total: state.resources[resource] } }
}

function upgrade(state: AccountState, building: BuildingKind, ctx: CommandContext): CommandResult {
  if ([...state.pending.values()].some((item) => item.kind === 'upgrade' && item.building === building)) {
    return { kind: 'rejected', reason: `${building} is already being upgraded` }
  }
  const cost = upgradeCost(state, building, ctx.rules)
  const missing = shortfall(state, cost)
  if (missing.length > 0) return { kind: 'rejected', reason: `not enough resources: missing ${missing.join(', ')}` }
  pay(state, cost)
  const correlationId = ctx.nextId('upg')
  const completeAt = ctx.now() + ctx.rules.buildings[building].durationPerLevelMs * state.buildings[building]
  state.pending.set(correlationId, { kind: 'upgrade', correlationId, building, completeAt })
  return { kind: 'accepted', correlationId, completeAt }
}

function train(state: AccountState, count: number, ctx: CommandContext): CommandResult {
  if ([...state.pending.values()].some((item) => item.kind === 'train')) return { kind: 'rejected', reason: 'troops are already in training' }
  const cost = { food: ctx.rules.troopCost.food * count, wood: ctx.rules.troopCost.wood * count, stone: ctx.rules.troopCost.stone * count }
  const missing = shortfall(state, cost)
  if (missing.length > 0) return { kind: 'rejected', reason: `not enough resources: missing ${missing.join(', ')}` }
  pay(state, cost)
  const correlationId = ctx.nextId('trn')
  const completeAt = ctx.now() + ctx.rules.trainDurationPerTroopMs * count
  state.pending.set(correlationId, { kind: 'train', correlationId, count, completeAt })
  return { kind: 'accepted', correlationId, completeAt }
}

function raiseShield(state: AccountState, ctx: CommandContext): CommandResult {
  const now = ctx.now()
  if (state.shieldUntil > now) return { kind: 'rejected', reason: 'a shield is already active' }
  const missing = shortfall(state, ctx.rules.shieldCost)
  if (missing.length > 0) return { kind: 'rejected', reason: `not enough resources: missing ${missing.join(', ')}` }
  pay(state, ctx.rules.shieldCost)
  state.shieldUntil = now + ctx.rules.shieldDurationMs
  return { kind: 'completed', outcome: { shieldEndsAt: state.shieldUntil } }
}

function say(state: AccountState, channel: ChatChannel, text: string, ctx: CommandContext): CommandResult {
  const trimmed = text.trim()
  if (trimmed === '') return { kind: 'rejected', reason: 'text must not be empty' }
  if (trimmed.length > ctx.rules.maxChatLength) return { kind: 'rejected', reason: `text is longer than ${ctx.rules.maxChatLength} characters` }
  if (channel === 'alliance' && state.profile.alliance === undefined) return { kind: 'rejected', reason: 'the account is not in an alliance' }
  const { accountId: sender, displayName: speaker, speakerRef } = state.profile
  const recipients = ctx.accountsInChannel(channel, sender)
  const at = ctx.now()
  for (const accountId of recipients) {
    ctx.emit(accountId, {
      type: 'chat.message',
      at,
      fields: { channel, speaker },
      playerText: [{ speaker, channel, text: trimmed, ...(speakerRef === undefined ? {} : { speakerRef }) }],
    })
  }
  return { kind: 'completed', outcome: { delivered: recipients.length } }
}

/** Execute one command whose arguments match the action schema. */
export function executeCommand(state: AccountState, action: string, args: JsonObject, ctx: CommandContext): CommandResult {
  switch (action) {
    case 'gather':
      return gather(state, args['resource'] as ResourceKind, ctx.rules)
    case 'upgrade':
      return upgrade(state, args['building'] as BuildingKind, ctx)
    case 'train':
      return train(state, args['count'] as number, ctx)
    case 'raise_shield':
      return raiseShield(state, ctx)
    case 'say':
      return say(state, args['channel'] as ChatChannel, args['text'] as string, ctx)
    default:
      return { kind: 'rejected', reason: `unknown action ${action}` }
  }
}
