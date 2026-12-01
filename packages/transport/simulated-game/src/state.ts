/**
 * Responsibilities: Hold the mutable state of one account in the simulated game and the plain views derived from it.
 * Contracts: `visibleViews` returns only what the account's player could see on screen; `hiddenView` returns the exact values a player cannot see, for tests of optional cropping.
 * Constraints: Pure data and pure functions of it; time arrives as arguments.
 */
import type { JsonObject } from '@game-agent/contracts'
import type { AccountProfile } from './accounts.ts'
import { BUILDING_KINDS, RESOURCE_KINDS, type BuildingKind, type GameRules, type ResourceKind } from './rules.ts'

/** Work an account started and the game has not finished yet. */
export type PendingWork =
  | { readonly kind: 'upgrade'; readonly correlationId: string; readonly building: BuildingKind; readonly completeAt: number }
  | { readonly kind: 'train'; readonly correlationId: string; readonly count: number; readonly completeAt: number }

/** A raid on its way to an account. */
export interface IncomingRaid {
  readonly raidId: string
  readonly attacker: string
  readonly strength: number
  readonly arrivesAt: number
}

/** Mutable state of one account. */
export interface AccountState {
  readonly profile: AccountProfile
  readonly resources: Record<ResourceKind, number>
  readonly buildings: Record<BuildingKind, number>
  troops: number
  shieldUntil: number
  readonly pending: Map<string, PendingWork>
  readonly raids: Map<string, IncomingRaid>
}

/** Fresh state from the directory entry. */
export function createAccountState(profile: AccountProfile): AccountState {
  const resources = Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, profile.startingResources?.[kind] ?? 0])) as Record<ResourceKind, number>
  const buildings = Object.fromEntries(BUILDING_KINDS.map((kind) => [kind, 1])) as Record<BuildingKind, number>
  return { profile, resources, buildings, troops: profile.startingTroops ?? 0, shieldUntil: 0, pending: new Map(), raids: new Map() }
}

/** Cost of upgrading `building` from its current level. */
export function upgradeCost(state: AccountState, building: BuildingKind, rules: GameRules): Record<ResourceKind, number> {
  const level = state.buildings[building]
  const perLevel = rules.buildings[building].perLevel
  return Object.fromEntries(RESOURCE_KINDS.map((kind) => [kind, perLevel[kind] * level])) as Record<ResourceKind, number>
}

/** Resources missing to pay `cost`, as `"<kind> <amount>"` items; empty when affordable. */
export function shortfall(state: AccountState, cost: Readonly<Record<ResourceKind, number>>): string[] {
  return RESOURCE_KINDS.filter((kind) => state.resources[kind] < cost[kind]).map((kind) => `${kind} ${cost[kind] - state.resources[kind]}`)
}

/** Subtract a cost already checked with `shortfall`. */
export function pay(state: AccountState, cost: Readonly<Record<ResourceKind, number>>): void {
  for (const kind of RESOURCE_KINDS) state.resources[kind] -= cost[kind]
}

/** Defense strength against a raid. */
export function defense(state: AccountState, rules: GameRules): number {
  return state.buildings.wall * rules.defensePerWallLevel + state.troops * rules.defensePerTroop
}

/** Coarse size label a player sees for an incoming raid. */
export function raidSizeLabel(strength: number, rules: GameRules): 'small' | 'medium' | 'large' {
  const span = rules.raid.maxStrength - rules.raid.minStrength
  const position = span <= 0 ? 0 : (strength - rules.raid.minStrength) / span
  return position < 1 / 3 ? 'small' : position < 2 / 3 ? 'medium' : 'large'
}

/**
 * Screens the account's player can open. Top-level fields are scalars where a rule is likely to test them
 * (agents mirror `<view>.<field>` into their blackboard); lists and cost tables stay nested for model context.
 * Times are game times.
 * @param now - game time.
 */
export function visibleViews(state: AccountState, rules: GameRules, now: number): Record<string, JsonObject> {
  const work = [...state.pending.values()]
  const upgrades = work.filter((item) => item.kind === 'upgrade')
  const training = work.filter((item) => item.kind === 'train')
  const raids = [...state.raids.values()].sort((left, right) => left.arrivesAt - right.arrivesAt)
  return {
    city: {
      displayName: state.profile.displayName,
      ...state.resources,
      ...state.buildings,
      upgrading: upgrades.map((item) => item.building),
      upgrades: upgrades.map((item) => ({ building: item.building, finishesAt: item.completeAt })),
    },
    costs: {
      ...Object.fromEntries(BUILDING_KINDS.map((kind) => [kind, upgradeCost(state, kind, rules)])),
      troop: { ...rules.troopCost },
      shield: { ...rules.shieldCost },
    },
    army: {
      troops: state.troops,
      inTraining: training.reduce((sum, item) => sum + item.count, 0),
      trainingFinishesAt: training[0]?.completeAt ?? null,
      shieldActive: state.shieldUntil > now,
      shieldEndsAt: state.shieldUntil > now ? state.shieldUntil : null,
    },
    alliance: { name: state.profile.alliance ?? null },
    threats: {
      incomingCount: raids.length,
      nextArrivalAt: raids[0]?.arrivesAt ?? null,
      incoming: raids.map((raid) => ({ raidId: raid.raidId, attacker: raid.attacker, size: raidSizeLabel(raid.strength, rules), arrivesAt: raid.arrivesAt })),
    },
  }
}

/** Exact values a player cannot see; exposed only when the server is configured to, so cropping can be tested. */
export function hiddenView(state: AccountState, rules: GameRules): JsonObject {
  return {
    defenseStrength: defense(state, rules),
    incomingRaidStrength: [...state.raids.values()].map((raid) => ({ raidId: raid.raidId, strength: raid.strength })),
  }
}
