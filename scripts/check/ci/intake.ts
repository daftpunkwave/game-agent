/**
 * Responsibilities: Validate merged main content against successful PR certification and receive matching proof data.
 * Contracts: Missing, stale, failed or unrelated receipts fail main intake; verified archives are copied without rebuilding.
 * Constraints: Whole-tree parity permits squash SHA changes. Push intake never authorizes coverage publication.
 */
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { api, downloadArtifact, mergedRunMatches, verifyRunProof, type MergedPullRequest, type WorkflowRun } from './github.ts'
import { createPlan } from '../plan/plan.ts'
import { readPlan } from '../plan/contracts.ts'
import { combinedReceiptMatches, receiptMatches, validPlan } from './receipt.ts'
import { treeOf } from '../plan/changes.ts'
import { restoreOutputs } from '../artifacts/archive.ts'
import type { CheckPlan, CombinedReceipt } from '../plan/contracts.ts'

/** Recompute all executable fingerprints and applicable lanes; only the squash commit identity may differ. */
export function mainReceiptMatches(current: CheckPlan, original: CheckPlan, receipt: CombinedReceipt): boolean {
  return validPlan(current) && combinedReceiptMatches(original, receipt)
    && current.tree === original.tree && original.fingerprints.policy === current.fingerprints.policy
    && original.fingerprints.runtime === current.fingerprints.runtime && original.fingerprints.source === current.fingerprints.source
    && current.smoke === original.smoke && current.coverage === original.coverage
    && JSON.stringify(current.platforms) === JSON.stringify(original.platforms)
    && current.platforms.every((platform) => {
      const proof = receipt.verification.find((item) => item.platform === platform)
      return proof !== undefined && receiptMatches(current, proof, platform)
    })
}

/** Consume one exact successful PR run associated with this merged commit. */
export function intake(root: string, repository: string, commit: string): void {
  const pulls = api<MergedPullRequest[]>(`repos/${repository}/commits/${commit}/pulls?per_page=100`)
    .filter((pr) => pr.merged_at !== null && pr.merge_commit_sha === commit)
  if (pulls.length !== 1) throw new Error('main intake requires exactly one merged PR for this commit')
  const pull = pulls[0]
  if (pull === undefined) throw new Error('Merged PR identity is missing')
  const prNumber = pull.number
  const tree = treeOf(root)
  const runs = api<{ workflow_runs: WorkflowRun[] }>(`repos/${repository}/actions/workflows/check.yml/runs?event=pull_request&status=success&per_page=50`).workflow_runs
  for (const run of runs) {
    if (!mergedRunMatches(repository, run, pull, prNumber, commit)) continue
    const directory = mkdtempSync(join(tmpdir(), 'game-agent-intake-'))
    try {
      if (!downloadArtifact(repository, run.id, 'receipt', directory)) continue
      const original = readPlan(join(directory, 'plan.json'))
      const receipt = JSON.parse(readFileSync(join(directory, 'combined.json'), 'utf8')) as CombinedReceipt
      if (!validPlan(original) || original.tree !== tree || original.coverage) continue
      const current = createPlan(root, { base: original.base, full: original.mode === 'full', coverage: false })
      if (!mainReceiptMatches(current, original, receipt) || !verifyRunProof(repository, run, original, receipt, directory, prNumber, original.platforms, commit)) continue
      const linux = receipt.verification.find((item) => item.platform === 'linux')
      if (linux !== undefined) {
        const archive = join(directory, 'verification-linux', 'outputs.tar.gz')
        restoreOutputs(root, archive, linux.outputDigest)
        copyFileSync(archive, join(root, 'outputs.tar.gz'))
      }
      if (process.env.GITHUB_OUTPUT !== undefined) appendFileSync(process.env.GITHUB_OUTPUT, `smoke=${receipt.smoke}\nrun=${run.id}\n`)
      process.stdout.write(`main receipt matches successful PR run ${run.id}; no build or tests repeated\n`)
      return
    } finally { rmSync(directory, { recursive: true, force: true }) }
  }
  throw new Error('No successful input-matched certification receipt covers this main commit; explicit repair verification is required')
}

if (import.meta.main) {
  const repository = process.env.GITHUB_REPOSITORY
  const commit = process.env.GITHUB_SHA
  if (repository === undefined || commit === undefined) throw new Error('GITHUB_REPOSITORY and GITHUB_SHA are required')
  intake(process.cwd(), repository, commit)
}
