/**
 * Responsibilities: Define the persisted change plan and verification receipt contracts.
 * Contracts: Plans name every applicable gate and suite; receipts bind successful verification to exact inputs.
 * Constraints: These records are data, not authorization. CI validates their origin and job results separately.
 */
import { readFileSync } from 'node:fs'

export type Platform = 'linux' | 'windows'

/** Boolean toggles selecting which independent static gate families apply to a change. */
export interface StaticGates {
  readonly headers: boolean
  readonly boundaries: boolean
  readonly projects: boolean
  readonly notices: boolean
  readonly docs: boolean
  readonly tooling: boolean
}

/** Test suite excluded from the current run along with the explicit reason. */
export interface OmittedSuite {
  readonly file: string
  readonly reason: string
}

/** Persisted change-scoped verification plan produced by `pnpm check:plan`. */
export interface CheckPlan {
  readonly version: 1
  readonly base: string
  readonly commit: string
  readonly tree: string
  readonly mode: 'affected' | 'full'
  readonly changed: readonly string[]
  readonly packages: readonly string[]
  readonly reasons: readonly string[]
  readonly static: StaticGates
  readonly source: readonly string[]
  readonly integration: Readonly<Record<Platform, readonly string[]>>
  readonly artifacts: Readonly<Record<Platform, readonly string[]>>
  readonly platforms: readonly Platform[]
  readonly omitted: readonly OmittedSuite[]
  readonly smoke: boolean
  readonly coverage: boolean
  readonly fingerprints: {
    readonly policy: string
    readonly runtime: string
    readonly source: string
    readonly verification: Readonly<Record<Platform, string>>
  }
}

/** Per-platform heavy verification receipt binding outputs to exact plan fingerprints. */
export interface VerificationReceipt {
  readonly version: 1
  readonly platform: Platform
  readonly fingerprint: string
  readonly runtime: string
  readonly policy: string
  readonly commit: string
  readonly tree: string
  readonly runId: string
  readonly attempt: string
  readonly node: string
  readonly integration: readonly string[]
  readonly artifacts: readonly string[]
  readonly outputDigest: string
  readonly coverageDigest: string | null
}

/** Read a versioned data plan without loading compiler or test-runner dependencies. */
export function readPlan(file: string): CheckPlan {
  const plan = JSON.parse(readFileSync(file, 'utf8')) as CheckPlan
  if (plan.version !== 1 || !Array.isArray(plan.platforms) || !Array.isArray(plan.source) || typeof plan.fingerprints?.runtime !== 'string') throw new Error(`${file}: unsupported check plan`)
  return plan
}

/** Combined multi-platform proof receipt consumed by `main` intake verification. */
export interface CombinedReceipt {
  readonly version: 1
  readonly runId: string
  readonly attempt: string
  readonly commit: string
  readonly tree: string
  readonly policy: string
  readonly runtime: string
  readonly smoke: boolean
  readonly platforms: readonly Platform[]
  readonly verification: readonly VerificationReceipt[]
}
