/**
 * Responsibilities: Define the generic content of the simulated game: resources, buildings, troops, chat channels, and raids, with their costs and durations, plus the action catalog derived from them.
 * Contracts: `DEFAULT_GAME_RULES` is plain data and can be replaced as a whole; the action catalog follows the rules (enums list the configured resources and buildings).
 * Constraints: Not a model of any real game; numbers are chosen to make settlement times and failures easy to observe in tests and accelerated runs.
 */
import type { ActionSpec } from '@game-agent/contracts'

/** Resource kinds an account owns. */
export type ResourceKind = 'food' | 'wood' | 'stone'
/** Buildings an account can upgrade. */
export type BuildingKind = 'farm' | 'lumber_mill' | 'quarry' | 'wall' | 'barracks'
/** Chat channels. */
export type ChatChannel = 'world' | 'alliance'

export const RESOURCE_KINDS: readonly ResourceKind[] = ['food', 'wood', 'stone']
export const BUILDING_KINDS: readonly BuildingKind[] = ['farm', 'lumber_mill', 'quarry', 'wall', 'barracks']
export const CHAT_CHANNELS: readonly ChatChannel[] = ['world', 'alliance']

/** Cost per level of one building; the cost of reaching level n+1 is `n * perLevel`. */
export interface BuildingRule {
  readonly perLevel: Readonly<Record<ResourceKind, number>>
  /** Upgrade duration per current level. */
  readonly durationPerLevelMs: number
  /** Resource whose gathering yield grows with this building's level, if any. */
  readonly boosts?: ResourceKind
}

/** Raid tuning. */
export interface RaidRule {
  /** Mean game time between raids on one account; 0 disables raids. */
  readonly meanIntervalMs: number
  /** Warning time between the announcement and the arrival. */
  readonly warningMs: number
  /** Attacking strength range. */
  readonly minStrength: number
  readonly maxStrength: number
  /** Share of each resource lost when a raid succeeds. */
  readonly lootShare: number
}

/** All tunable content of the simulated game. */
export interface GameRules {
  /** Base amount gathered per action, plus 10 per level of the boosting building. */
  readonly gatherBase: number
  readonly buildings: Readonly<Record<BuildingKind, BuildingRule>>
  /** Cost of one troop. */
  readonly troopCost: Readonly<Record<ResourceKind, number>>
  readonly trainDurationPerTroopMs: number
  /** Most troops in one training order. */
  readonly maxTrainBatch: number
  readonly shieldCost: Readonly<Record<ResourceKind, number>>
  readonly shieldDurationMs: number
  /** Defense per wall level and per troop. */
  readonly defensePerWallLevel: number
  readonly defensePerTroop: number
  readonly raid: RaidRule
  /** Mean game time between scripted chat lines in one channel; 0 disables them. */
  readonly ambientChatIntervalMs: number
  /** Longest chat line accepted from an account. */
  readonly maxChatLength: number
}

const MINUTE = 60_000

/** Defaults used by the bundled scenario. */
export const DEFAULT_GAME_RULES: GameRules = {
  gatherBase: 25,
  buildings: {
    farm: { perLevel: { food: 10, wood: 40, stone: 0 }, durationPerLevelMs: 10 * MINUTE, boosts: 'food' },
    lumber_mill: { perLevel: { food: 10, wood: 30, stone: 10 }, durationPerLevelMs: 10 * MINUTE, boosts: 'wood' },
    quarry: { perLevel: { food: 10, wood: 40, stone: 0 }, durationPerLevelMs: 12 * MINUTE, boosts: 'stone' },
    wall: { perLevel: { food: 0, wood: 20, stone: 60 }, durationPerLevelMs: 15 * MINUTE },
    barracks: { perLevel: { food: 20, wood: 40, stone: 20 }, durationPerLevelMs: 15 * MINUTE },
  },
  troopCost: { food: 10, wood: 5, stone: 0 },
  trainDurationPerTroopMs: MINUTE,
  maxTrainBatch: 50,
  shieldCost: { food: 0, wood: 0, stone: 50 },
  shieldDurationMs: 4 * 60 * MINUTE,
  defensePerWallLevel: 15,
  defensePerTroop: 2,
  raid: { meanIntervalMs: 6 * 60 * MINUTE, warningMs: 20 * MINUTE, minStrength: 10, maxStrength: 120, lootShare: 0.2 },
  ambientChatIntervalMs: 30 * MINUTE,
  maxChatLength: 200,
}

/**
 * Actions offered to every account. Parameter schemas use the contracts JSON Schema subset so the same
 * definitions validate arguments on the server and describe tools to agents.
 */
export function gameActions(rules: GameRules): readonly ActionSpec[] {
  return [
    {
      name: 'gather',
      description: `Gather one resource. Completes immediately with ${rules.gatherBase} units plus 10 per level of the matching production building.`,
      parameters: { type: 'object', properties: { resource: { type: 'string', enum: RESOURCE_KINDS } }, required: ['resource'], additionalProperties: false },
      consumesResources: false,
      tags: ['resource-gain'],
      semantics: { completion: 'immediate' },
    },
    {
      name: 'upgrade',
      description: 'Upgrade one building by a level. Spends resources now; the upgrade finishes later and is reported by a building.upgraded event. One upgrade per building at a time.',
      parameters: { type: 'object', properties: { building: { type: 'string', enum: BUILDING_KINDS } }, required: ['building'], additionalProperties: false },
      consumesResources: true,
      tags: ['spending'],
      semantics: { completion: 'deferred', completionEvents: ['building.upgraded'] },
    },
    {
      name: 'train',
      description: `Train troops. Spends resources now; the troops are ready later and reported by a troops.trained event. One training order at a time, at most ${rules.maxTrainBatch} troops.`,
      parameters: { type: 'object', properties: { count: { type: 'integer', minimum: 1, maximum: rules.maxTrainBatch } }, required: ['count'], additionalProperties: false },
      consumesResources: true,
      tags: ['spending', 'combat'],
      semantics: { completion: 'deferred', completionEvents: ['troops.trained'], exclusiveGroup: 'training' },
    },
    {
      name: 'raise_shield',
      description: 'Raise a protective shield that stops raids for a while. Pay the shield cost immediately.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      consumesResources: true,
      tags: ['spending', 'combat'],
      semantics: {
        completion: 'immediate',
        costs: RESOURCE_KINDS.filter(resource => rules.shieldCost[resource] !== 0).map(resource => ({ resource, amount: rules.shieldCost[resource] })),
      },
    },
    {
      name: 'say',
      description: 'Post a message to a chat channel. Other accounts in the channel receive it as a chat.message event.',
      parameters: {
        type: 'object',
        properties: { channel: { type: 'string', enum: CHAT_CHANNELS }, text: { type: 'string' } },
        required: ['channel', 'text'],
        additionalProperties: false,
      },
      consumesResources: false,
      tags: ['social'],
      semantics: { completion: 'immediate' },
    },
  ]
}
