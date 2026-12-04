/** Agent preset shape and the registry configuration. */
import type { Volatile } from '@game-agent/kernel'
import type { NpcPresetProfile } from './types.ts'
/** Public preset roster and selection configuration. */
/** One declared preset and its current activation failure, if any. */
export interface AgentPreset {
  readonly id: string
  readonly name?: string
  readonly description?: string
  readonly order?: number
  readonly broken?: string
  readonly npc?: NpcPresetProfile
}

/** Registry selection policy. */
export interface Config {
  /** Deployment default when the caller omits a preset. */
  default: string
  /** User-selected default; edited through Settings. */
  selectedDefault: Volatile<string | undefined>
  /** UI-authored definitions keyed by stable preset identity. */
  npcPresets?: Volatile<Record<string, NpcPresetProfile>>
}
