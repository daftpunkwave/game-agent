/**
 * Responsibilities: Define durable records for commands sent through an external NPC takeover channel.
 * Contracts: A command keeps the original game intent, lease identity, and settlement state so a host can reconcile it after a fault.
 * Constraints: This module contains only game-independent types. Transport, persistence, authentication, and game rules stay in adapters.
 */
import type { CommandReceipt, GameIntent } from './game.ts'
import type { ResourceReservation } from './resource-coordination.ts'

/** Durable format for takeover command records. */
export const TAKEOVER_COMMAND_FORMAT = 'game-agent.takeover/v1'

/** State of an operator command across send and reconciliation. */
export type TakeoverCommandState = 'pending' | 'accepted' | 'succeeded' | 'failed' | 'rejected' | 'unknown'

/** One durable operator command record. */
export interface TakeoverCommandRecord {
  readonly format: typeof TAKEOVER_COMMAND_FORMAT
  readonly agentId: string
  readonly account: string
  readonly leaseId: string
  readonly intent: GameIntent
  readonly state: TakeoverCommandState
  readonly issuedAt: number
  readonly updatedAt: number
  readonly receipt?: CommandReceipt
  readonly correlationId?: string
  readonly reason?: string
  readonly resourceReservation?: ResourceReservation
}

/** Durable store used by the host to recover external commands after a process fault. */
export interface TakeoverCommandStore {
  load(agentId: string): Promise<readonly TakeoverCommandRecord[]>
  /** Persist a host snapshot without regressing terminal records from another host. */
  save(agentId: string, records: readonly TakeoverCommandRecord[]): Promise<void>
}
