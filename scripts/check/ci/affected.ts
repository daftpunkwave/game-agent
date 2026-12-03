/**
 * Responsibilities: Provide the local affected-check entry using the same plan and runners as CI.
 * Contracts: Iteration runs selected static and fast source checks; --certify explicitly includes build and heavy lanes.
 * Constraints: Local execution never publishes remote results or implies permission to push or merge.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { execa } from 'execa'
import { createPlan, planArguments } from '../plan/plan.ts'
import { runStatic } from '../static/run.ts'
import { runSuites } from '../source/run.ts'

const args = process.argv.slice(2)
const certify = args.includes('--certify')
const plan = createPlan(process.cwd(), planArguments(args.filter((arg) => arg !== '--certify')))
const directory = mkdtempSync(join(tmpdir(), 'game-agent-affected-'))
const planPath = join(directory, 'plan.json')
writeFileSync(planPath, JSON.stringify(plan))
try {
  let status = runStatic(plan.static)
  if (status === 0) status = runSuites(planPath, 'source')
  if (status === 0 && certify && plan.platforms.length > 0) {
    const build = await execa('pnpm', ['build'], { stdio: 'inherit', reject: false })
    status = build.exitCode ?? 1
    if (status === 0) status = spawnSync(process.execPath, ['scripts/check/artifacts/smoke.ts'], { stdio: 'inherit' }).status ?? 1
    if (status === 0) status = runSuites(planPath, 'integration')
    if (status === 0) status = runSuites(planPath, 'artifacts')
  }
  if (status === 0 && !certify && plan.platforms.length > 0) process.stdout.write(`Heavy certification still required on ${plan.platforms.join(', ')}\n`)
  process.exitCode = status
} finally { rmSync(directory, { recursive: true, force: true }) }
