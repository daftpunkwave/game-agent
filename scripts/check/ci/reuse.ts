/**
 * Responsibilities: Reuse only completed PR verification runs with identical current test and runtime inputs.
 * Contracts: Failed, cancelled, expired, different-policy and different-input runs never satisfy a current gate.
 * Constraints: Searches the same PR only and verifies API job conclusions and saved bytes before accepting proof.
 */
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { api, downloadArtifact, verifyRunProof, type WorkflowRun } from './github.ts'
import { combinedReceiptMatches, receiptMatches, validPlan } from './receipt.ts'
import { readPlan } from '../plan/contracts.ts'
import type { CheckPlan, CombinedReceipt } from '../plan/contracts.ts'

/** Match the old run's own plan first, then check that its verified scope satisfies the current plan. */
export function reusable(plan: CheckPlan, previous: CheckPlan, receipt: CombinedReceipt): boolean {
  return validPlan(plan) && combinedReceiptMatches(previous, receipt)
    && previous.fingerprints.source === plan.fingerprints.source
    && receipt.policy === plan.fingerprints.policy && receipt.runtime === plan.fingerprints.runtime
    && plan.platforms.every((platform) => {
      const item = receipt.verification.find((candidate) => candidate.platform === platform)
      return item !== undefined && receiptMatches(plan, item, platform)
    })
}

/** A bounded search misses old proof conservatively; it never expands scope or treats API failure as success. */
export function findReuse(plan: CheckPlan, repository: string, prNumber: number, currentRun: string): string | undefined {
  if (!validPlan(plan)) throw new Error('Invalid current verification plan')
  const runs = api<{ workflow_runs: WorkflowRun[] }>(`repos/${repository}/actions/workflows/check.yml/runs?event=pull_request&status=success&per_page=30`).workflow_runs
  for (const run of runs) {
    if (String(run.id) === currentRun || !run.pull_requests.some((pr) => pr.number === prNumber)) continue
    const directory = mkdtempSync(join(tmpdir(), 'game-agent-proof-'))
    try {
      if (!downloadArtifact(repository, run.id, 'receipt', directory)) continue
      const previous = readPlan(join(directory, 'plan.json'))
      const receipt = JSON.parse(readFileSync(join(directory, 'combined.json'), 'utf8')) as CombinedReceipt
      if (reusable(plan, previous, receipt) && verifyRunProof(repository, run, previous, receipt, directory, prNumber, plan.platforms)) return String(run.id)
    } finally { rmSync(directory, { recursive: true, force: true }) }
  }
  return undefined
}

if (import.meta.main) {
  const [planPath] = process.argv.slice(2)
  if (planPath === undefined) throw new Error('reuse.ts requires plan.json')
  const plan = readPlan(planPath)
  if (!validPlan(plan)) throw new Error('Invalid current verification plan')
  const repository = process.env.GITHUB_REPOSITORY
  const number = Number(process.env.PR_NUMBER)
  let run = ''
  if (repository !== undefined && Number.isSafeInteger(number) && number > 0) run = findReuse(plan, repository, number, process.env.GITHUB_RUN_ID ?? '') ?? ''
  if (process.env.GITHUB_OUTPUT !== undefined) appendFileSync(process.env.GITHUB_OUTPUT, `reuse=${run}\n`)
  process.stdout.write(run === '' ? 'No identical successful verification is reusable\n' : `Reuse successful input-matched run ${run}\n`)
}
