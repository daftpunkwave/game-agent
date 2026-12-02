/**
 * Responsibilities: Expose complete current-platform source, integration, and artifact lane commands locally.
 * Contracts: Uses the same exhaustive plan as CI, without implicitly building for tests that require artifacts.
 * Constraints: Full means all applicable keyless suites; external and standard-user sandbox certification stay explicit.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPlan } from '../plan/plan.ts'
import { runSuites } from './run.ts'

const [lane, ...extra] = process.argv.slice(2)
if (!['source', 'integration', 'artifacts'].includes(lane ?? '') || extra.length > 0) throw new Error('Expected exactly source, integration, or artifacts')
const directory = mkdtempSync(join(tmpdir(), 'game-agent-lane-'))
try {
  const planPath = join(directory, 'plan.json')
  writeFileSync(planPath, JSON.stringify(createPlan(process.cwd(), { base: 'HEAD', full: true })))
  process.exitCode = runSuites(planPath, lane as 'source' | 'integration' | 'artifacts')
} finally { rmSync(directory, { recursive: true, force: true }) }
