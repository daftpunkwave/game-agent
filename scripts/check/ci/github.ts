/**
 * Responsibilities: Read immutable workflow provenance and artifact metadata through GitHub's authenticated API.
 * Contracts: API failures are explicit; callers never mistake unavailable provenance for a successful check.
 * Constraints: GET only. No PR code is executed with a write token, and no response is interpolated into shell source.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CheckPlan, CombinedReceipt, Platform, VerificationReceipt } from '../plan/contracts.ts'
import { combinedReceiptMatches, fileDigest } from './receipt.ts'
import { repositoryTool } from '../../repository-tools.ts'

/** Read a JSON API result using the runner's read-only token or the developer's configured gh account. */
export function api<T>(path: string): T {
  return JSON.parse(execFileSync(repositoryTool('gh'), ['api', path], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })) as T
}

/** Subset of GitHub Actions workflow run fields checked by provenance verification. */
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

/** Merged pull request metadata used to match a workflow run to the squash commit on `main`. */
export interface MergedPullRequest {
  readonly number: number
  readonly merged_at: string | null
  readonly merge_commit_sha: string | null
  readonly head: { readonly sha: string; readonly ref: string }
  readonly base: { readonly ref: string; readonly repo: { readonly full_name: string } }
}

/** Bind a merged PR to its exact tested head when the workflow API omits closed PR associations. */
export function mergedRunMatches(repository: string, run: WorkflowRun, pull: MergedPullRequest, prNumber: number, commit: string): boolean {
  return run.event === 'pull_request' && pull.number === prNumber && pull.merged_at !== null
    && pull.merge_commit_sha === commit && pull.base.ref === 'main' && pull.base.repo.full_name === repository
    && pull.head.sha === run.head_sha && pull.head.ref === run.head_branch
}

/** Minimal GitHub Actions job conclusion record returned by the runs API. */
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
  execFileSync(repositoryTool('gh'), ['run', 'download', String(id), '--repo', repository, '--name', name, '--dir', directory], { stdio: 'inherit' })
  return true
}

/** Verify saved bytes and the current producing attempt, whether verification ran or reused matched prior results. */
export function verifyRunProof(repository: string, run: WorkflowRun, plan: CheckPlan, receipt: CombinedReceipt, directory: string, prNumber: number, platforms: readonly Platform[] = plan.platforms, mergedCommit?: string): boolean {
  const associated = mergedCommit === undefined ? run.pull_requests.some((pr) => pr.number === prNumber)
    : mergedRunMatches(repository, run, api<MergedPullRequest>(`repos/${repository}/pulls/${prNumber}`), prNumber, mergedCommit)
  if (!combinedReceiptMatches(plan, receipt) || receipt.runId !== String(run.id) || receipt.attempt !== String(run.run_attempt)
    || !associated || !trustedRun(run, runJobs(repository, run.id, run.run_attempt), plan.platforms)) return false
  for (const platform of platforms) {
    const expected = receipt.verification.find((item) => item.platform === platform)
    if (expected === undefined) return false
    const outputs = join(directory, `verification-${platform}`)
    if (!downloadArtifact(repository, run.id, `verification-${platform}`, outputs)) return false
    const saved = JSON.parse(readFileSync(join(outputs, 'receipt.json'), 'utf8')) as VerificationReceipt
    if (JSON.stringify(saved) !== JSON.stringify(expected) || fileDigest(join(outputs, 'outputs.tar.gz')) !== expected.outputDigest
      || (expected.coverageDigest !== null && fileDigest(join(outputs, 'coverage/lcov.info')) !== expected.coverageDigest)) return false
    if (expected.runId !== String(run.id) || expected.attempt !== String(run.run_attempt)
      || expected.commit !== plan.commit || expected.tree !== plan.tree) return false
  }
  return true
}
