/**
 * Responsibilities: Restore an input-matched successful platform receipt and its compiled archive for PR reuse.
 * Contracts: Checks the same PR, original run identity, current plan and saved archive bytes before restoring outputs.
 * Constraints: A miss fails; the original archive is copied byte-for-byte rather than repacked under an old digest.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { api, downloadArtifact, verifyRunProof, type WorkflowRun } from './github.ts'
import { reusable } from './reuse.ts'
import { readPlan } from '../plan/contracts.ts'
import { restoreOutputs } from '../artifacts/archive.ts'
import type { CombinedReceipt, Platform } from '../plan/contracts.ts'

const [planPath, idText, platform, output] = process.argv.slice(2)
if (planPath === undefined || idText === undefined || output === undefined || !['linux', 'windows'].includes(platform ?? '')) throw new Error('Usage: restore.ts <plan> <run-id> <linux|windows> <receipt-output>')
const repository = process.env.GITHUB_REPOSITORY
const prNumber = Number(process.env.PR_NUMBER)
if (repository === undefined || !Number.isSafeInteger(prNumber) || prNumber < 1) throw new Error('GITHUB_REPOSITORY and PR_NUMBER are required')
const id = Number(idText)
if (!Number.isSafeInteger(id) || id < 1) throw new Error('Invalid reusable run id')
const run = api<WorkflowRun>(`repos/${repository}/actions/runs/${id}`)
if (run.id !== id) throw new Error('Reusable run identity does not match the request')
const directory = mkdtempSync(join(tmpdir(), 'game-agent-restore-'))
try {
  if (!downloadArtifact(repository, id, 'receipt', directory)) throw new Error('Missing reusable run receipt')
  const previous = readPlan(join(directory, 'plan.json'))
  const combined = JSON.parse(readFileSync(join(directory, 'combined.json'), 'utf8')) as CombinedReceipt
  const receipt = combined.verification?.find((item) => item.platform === platform)
  if (!reusable(readPlan(planPath), previous, combined) || receipt === undefined
    || !verifyRunProof(repository, run, previous, combined, directory, prNumber, [platform as Platform])) throw new Error('Reusable proof no longer matches the current plan or producing run')
  const archive = join(directory, `verification-${platform}`, 'outputs.tar.gz')
  restoreOutputs(process.cwd(), archive, receipt.outputDigest)
  copyFileSync(archive, 'outputs.tar.gz')
  writeFileSync(output, `${JSON.stringify(receipt, null, 2)}\n`)
} finally {
  rmSync(directory, { recursive: true, force: true })
}
