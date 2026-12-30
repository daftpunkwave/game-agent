/**
 * Responsibilities: Define a versioned per-agent recovery boundary for the game host.
 * Contracts: A single writer stores the ledger, event position and cropped memory together.
 * Constraints: Only the composition layer performs file or database I/O. Treat checkpoints as private account data.
 */
import type { ActionFeedback, EventCheckpoint } from '@game-agent/contracts'
import type { QuotaCheckpoint, ResourceRecoveryIntent } from '@game-agent/gateway'
import type { InboxCheckpoint } from '@game-agent/inbox'
import type { LedgerCheckpoint } from '@game-agent/intent-ledger'
import type { BudgetUsage } from './budget.ts'
import type { WorldState, WorldWatermarks } from './world.ts'
import type { GoalCheckpoint } from './goals.ts'
import type { SocialCheckpoint } from './social.ts'
import type { TreeRunnerCheckpoint } from '@game-agent/behavior-tree'

export const RUNTIME_FORMAT = 'game-agent.runtime/v1'

export interface RuntimeCheckpoint {
  readonly format: typeof RUNTIME_FORMAT
  readonly agentId: string
  readonly transport: string
  readonly visibility: string
  readonly ledger: LedgerCheckpoint
  readonly inbox: InboxCheckpoint
  readonly events?: EventCheckpoint
  readonly quota: QuotaCheckpoint
  readonly actions: readonly ActionFeedback[]
  readonly memory: ReturnType<WorldState['history']>
  readonly memoryWatermarks?: WorldWatermarks
  readonly decisions: BudgetUsage
  readonly goals?: GoalCheckpoint
  readonly social?: SocialCheckpoint
  /** Deterministic behavior-tree progress. Older checkpoints may omit this field. */
  readonly runner?: TreeRunnerCheckpoint
  /** Resource mutations whose coordinator response was not observed. */
  readonly resourceRecovery?: readonly ResourceRecoveryIntent[]
}

export interface CheckpointStore {
  load(agentId: string): Promise<RuntimeCheckpoint | undefined>
  save(agentId: string, checkpoint: RuntimeCheckpoint): Promise<void>
}

/** Keeps continuity across host replacements in the same process. */
export class InMemoryCheckpointStore implements CheckpointStore {
  private readonly states = new Map<string, RuntimeCheckpoint>()

  async load(agentId: string): Promise<RuntimeCheckpoint | undefined> {
    return structuredClone(this.states.get(agentId))
  }

  async save(agentId: string, checkpoint: RuntimeCheckpoint): Promise<void> {
    if (agentId !== checkpoint.agentId || checkpoint.format !== RUNTIME_FORMAT) throw new Error('Checkpoint identity mismatch')
    this.states.set(agentId, structuredClone(checkpoint))
  }
}
