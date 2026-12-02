/**
 * Responsibilities: Read immutable workflow provenance and artifact metadata through GitHub's authenticated API.
 * Contracts: API failures are explicit; callers never mistake unavailable provenance for a successful check.
 * Constraints: GET only. No PR code is executed with a write token, and no response is interpolated into shell source.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readPlan } from '../plan/contracts.ts'
import type { CheckPlan, CombinedReceipt, Platform, VerificationReceipt } from '../plan/contracts.ts'
import { combinedReceiptMatches, fileDigest } from './receipt.ts'

/** Read a JSON API result using the runner's read-only token or the developer's configured gh account. */
export function api<T>(path: string): T {
  return JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })) as T
}

export interface WorkflowRun {
  readonly id: number
  readonly run_attempt: number
  readonly head_sha: string
  readonly head_branch: string
  readonly event: string
  readonly conclusion: string | null
  readonly path: string
  readonly pull_requests: readonly { readonly number: number }[]
}

export interface WorkflowJob {
  readonly name: string
  readonly conclusion: string | null
}

/** A known receipt can only come from a completed PR verification workflow, not an arbitrary uploaded file. */
export function trustedRun(run: WorkflowRun, jobs: readonly WorkflowJob[], requiredPlatforms: readonly string[]): boolean {
  return Number.isSafeInteger(run.id) && run.id > 0 && Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0
    && run.path === '.github/workflows/check.yml' && run.event === 'pull_request' && run.conclusion === 'success'
    && ['check (ubuntu-latest)', 'certification', ...requiredPlatforms.map((platform) => `verify (${platform})`)]
      .every((name) => jobs.some((job) => job.name === name && job.conclusion === 'success'))
}

/** Read every job page for a specific immutable run attempt, including large matrix workflows. */
export function runJobs(repository: string, id: number, attempt: number): WorkflowJob[] {
  const result: WorkflowJob[] = []
  for (let page = 1; ; page += 1) {
    const response = api<{ jobs: WorkflowJob[] }>(`repos/${repository}/actions/runs/${id}/attempts/${attempt}/jobs?per_page=100&page=${page}`)
    result.push(...response.jobs)
    if (response.jobs.length < 100) return result
  }
}

/** Download only a named data artifact from a known run into an isolated directory. */
export function downloadArtifact(repository: string, id: number, name: string, directory: string): boolean {
  const response = api<{ artifacts: { name: string; expired: boolean }[] }>(`repos/${repository}/actions/runs/${id}/artifacts?per_page=100`)
  if (!response.artifacts.some((artifact) => artifact.name === name && !artifact.expired)) return false
  mkdirSync(directory, { recursive: true })
  execFileSync('gh', ['run', 'download', String(id), '--repo', repository, '--name', name, '--dir', directory], { stdio: 'inherit' })
  return true
}

/** Verify saved bytes and the actual producing run, including receipts carried forward by a later reuse job. */
export function verifyRunProof(repository: string, run: WorkflowRun, plan: CheckPlan, receipt: CombinedReceipt, directory: string, prNumber: number, platforms: readonly Platform[] = plan.platforms): boolean {
  if (!combinedReceiptMatches(plan, receipt) || receipt.runId !== String(run.id) || receipt.attempt !== String(run.run_attempt)
    || !run.pull_requests.some((pr) => pr.number === prNumber)
    || !trustedRun(run, runJobs(repository, run.id, run.run_attempt), plan.platforms)) return false
  for (const platform of platforms) {
    const expected = receipt.verification.find((item) => item.platform === platform)
    if (expected === undefined) return false
    const outputs = join(directory, `verification-${platform}`)
    if (!downloadArtifact(repository, run.id, `verification-${platform}`, outputs)) return false
    const saved = JSON.parse(readFileSync(join(outputs, 'receipt.json'), 'utf8')) as VerificationReceipt
    if (JSON.stringify(saved) !== JSON.stringify(expected) || fileDigest(join(outputs, 'outputs.tar.gz')) !== expected.outputDigest
      || (expected.coverageDigest !== null && fileDigest(join(outputs, 'coverage/lcov.info')) !== expected.coverageDigest)) return false
    if (expected.runId === String(run.id)) {
      if (expected.attempt !== String(run.run_attempt) || expected.commit !== plan.commit || expected.tree !== plan.tree) return false
      continue
    }
    const origin = api<WorkflowRun>(`repos/${repository}/actions/runs/${expected.runId}`)
    const originDirectory = join(directory, `origin-${platform}`)
    if (String(origin.id) !== expected.runId || expected.attempt !== String(origin.run_attempt)
      || !origin.pull_requests.some((pr) => pr.number === prNumber)
      || !downloadArtifact(repository, origin.id, 'receipt', originDirectory)) return false
    const originPlan = readPlan(join(originDirectory, 'plan.json'))
    const originReceipt = JSON.parse(readFileSync(join(originDirectory, 'combined.json'), 'utf8')) as CombinedReceipt
    if (!combinedReceiptMatches(originPlan, originReceipt) || originReceipt.runId !== expected.runId || originReceipt.attempt !== expected.attempt
      || (['policy', 'runtime', 'source'] as const).some((key) => originPlan.fingerprints[key] !== plan.fingerprints[key])
      || expected.commit !== originPlan.commit || expected.tree !== originPlan.tree
      || !trustedRun(origin, runJobs(repository, origin.id, origin.run_attempt), originPlan.platforms)
      || JSON.stringify(originReceipt.verification.find((item) => item.platform === platform)) !== JSON.stringify(expected)) return false
  }
  return true
}
