/**
 * Responsibilities: Bind successful platform verification to source inputs and exact reusable compiled bytes.
 * Contracts: A receipt includes an output digest; combining receipts checks every required platform and fingerprint.
 * Constraints: JSON is not proof of CI success. Reuse and main intake additionally verify GitHub run provenance.
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { readPlan } from '../plan/contracts.ts'
import type { CheckPlan, CombinedReceipt, Platform, VerificationReceipt } from '../plan/contracts.ts'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') && new Set(value).size === value.length
}

function digest(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
}

function identity(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value)
}

/** Check the persisted invariants that control lane selection, coverage and proof identity. */
export function validPlan(value: unknown): value is CheckPlan {
  if (!record(value) || !record(value.fingerprints) || !record(value.fingerprints.verification)
    || !record(value.integration) || !record(value.artifacts) || !record(value.static)) return false
  const platforms = value.platforms
  if (!strings(platforms) || platforms.some((platform) => !['linux', 'windows'].includes(platform))
    || (platforms.includes('windows') && !platforms.includes('linux'))) return false
  const gates = ['headers', 'boundaries', 'projects', 'notices', 'docs', 'tooling']
  const staticGates = value.static
  const integration = value.integration
  const artifacts = value.artifacts
  const fingerprints = value.fingerprints
  const verification = fingerprints.verification as Record<string, unknown>
  return value.version === 1 && typeof value.mode === 'string' && ['affected', 'full'].includes(value.mode)
    && [value.base, value.commit, value.tree].every((item) => typeof item === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(item))
    && ['changed', 'packages', 'reasons', 'source'].every((key) => strings(value[key]))
    && Array.isArray(value.omitted) && value.omitted.every((item) => record(item) && typeof item.file === 'string' && typeof item.reason === 'string')
    && gates.every((gate) => typeof staticGates[gate] === 'boolean')
    && ['linux', 'windows'].every((platform) => strings(integration[platform]) && strings(artifacts[platform]) && digest(verification[platform]))
    && ['policy', 'runtime', 'source'].every((key) => digest(fingerprints[key]))
    && typeof value.smoke === 'boolean' && value.smoke === platforms.includes('linux')
    && typeof value.coverage === 'boolean' && (!value.coverage || (value.mode === 'full' && platforms.length === 2))
    && (value.mode !== 'full' || (platforms.length === 2 && gates.every((gate) => staticGates[gate] === true)))
}

/** Hash the saved bytes without importing planner, compiler or test-runner modules. */
export function fileDigest(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** Fingerprints permit reuse; each receipt is still reissued by the current run after verified output restoration. */
export function receiptMatches(plan: CheckPlan, receipt: VerificationReceipt, platform: Platform): boolean {
  return validPlan(plan) && record(receipt) && plan.platforms.includes(platform)
    && receipt.version === 1 && receipt.platform === platform
    && receipt.fingerprint === plan.fingerprints.verification[platform]
    && receipt.runtime === plan.fingerprints.runtime && receipt.policy === plan.fingerprints.policy
    && strings(receipt.integration) && JSON.stringify(receipt.integration) === JSON.stringify(plan.integration[platform])
    && strings(receipt.artifacts) && JSON.stringify(receipt.artifacts) === JSON.stringify(plan.artifacts[platform])
    && [receipt.commit, receipt.tree].every((item) => typeof item === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(item))
    && digest(receipt.outputDigest) && identity(receipt.runId) && identity(receipt.attempt)
    && receipt.node === 'v24.22.3'
    && (plan.coverage && platform === 'linux' ? digest(receipt.coverageDigest) : receipt.coverageDigest === null)
}

/** Combined proof must describe this exact plan and contain one, and only one, receipt per selected platform. */
export function combinedReceiptMatches(plan: CheckPlan, receipt: CombinedReceipt): boolean {
  if (!validPlan(plan) || !record(receipt) || !Array.isArray(receipt.verification)) return false
  return receipt.version === 1 && identity(receipt.runId) && identity(receipt.attempt)
    && receipt.commit === plan.commit && receipt.tree === plan.tree
    && receipt.policy === plan.fingerprints.policy && receipt.runtime === plan.fingerprints.runtime
    && receipt.smoke === plan.smoke && strings(receipt.platforms) && JSON.stringify(receipt.platforms) === JSON.stringify(plan.platforms)
    && receipt.verification.length === plan.platforms.length
    && receipt.verification.every((item) => record(item) && item.runId === receipt.runId && item.attempt === receipt.attempt)
    && plan.platforms.every((platform) => {
      const items = receipt.verification.filter((item) => record(item) && item.platform === platform)
      return items.length === 1 && receiptMatches(plan, items[0] as VerificationReceipt, platform)
    })
}

/** Verify that successful child jobs cover the plan, not just the jobs that happened to run. */
export function combineReceipts(plan: CheckPlan, receipts: readonly VerificationReceipt[], runId: string, attempt: string): CombinedReceipt {
  const combined: CombinedReceipt = { version: 1, runId, attempt, commit: plan.commit, tree: plan.tree,
    policy: plan.fingerprints.policy, runtime: plan.fingerprints.runtime, smoke: plan.smoke,
    platforms: plan.platforms, verification: [...receipts] }
  if (receipts.some((receipt) => receipt.runId !== runId || receipt.attempt !== attempt)) throw new Error('Mixed attempts or foreign run receipts; record every platform in the current attempt')
  if (!combinedReceiptMatches(plan, combined)) throw new Error('Missing or stale verification receipt, or invalid plan identity')
  return combined
}

/** Publish one receipt only after verification and archiving the exact compiled outputs. */
export function writeVerification(planPath: string, platform: Platform, archive: string, output: string): void {
  const plan = readPlan(planPath)
  if (!validPlan(plan) || !plan.platforms.includes(platform)) throw new Error(`Invalid plan or unselected ${platform} platform`)
  const receipt: VerificationReceipt = {
    version: 1, platform, fingerprint: plan.fingerprints.verification[platform],
    runtime: plan.fingerprints.runtime, policy: plan.fingerprints.policy,
    commit: plan.commit, tree: plan.tree, runId: process.env.GITHUB_RUN_ID ?? '0', attempt: process.env.GITHUB_RUN_ATTEMPT ?? '1',
    node: process.version, integration: plan.integration[platform], artifacts: plan.artifacts[platform],
    outputDigest: fileDigest(archive),
    coverageDigest: plan.coverage && platform === 'linux' ? fileDigest('coverage/lcov.info') : null,
  }
  if (!receiptMatches(plan, receipt, platform)) throw new Error('Invalid verification run identity or runtime')
  writeFileSync(output, `${JSON.stringify(receipt, null, 2)}\n`)
}

if (import.meta.main) {
  const [mode, planPath, ...args] = process.argv.slice(2)
  if (planPath === undefined) throw new Error('receipt.ts requires a plan path')
  if (mode === 'write') {
    const [platform, archive, output] = args
    if (!['linux', 'windows'].includes(platform ?? '') || archive === undefined || output === undefined || args.length !== 3) throw new Error('Usage: receipt.ts write <plan> <platform> <archive> <output>')
    writeVerification(planPath, platform as Platform, archive, output)
  } else if (mode === 'combine') {
    const [output, ...files] = args
    if (output === undefined) throw new Error('combine requires an output path')
    const receipts = files.map((file) => JSON.parse(readFileSync(file, 'utf8')) as VerificationReceipt)
    writeFileSync(output, `${JSON.stringify(combineReceipts(readPlan(planPath), receipts, process.env.GITHUB_RUN_ID ?? '0', process.env.GITHUB_RUN_ATTEMPT ?? '1'), null, 2)}\n`)
  } else throw new Error('Expected write or combine')
}
