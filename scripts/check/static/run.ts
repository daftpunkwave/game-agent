/**
 * Responsibilities: Execute selected static gate families before any expensive runtime verification.
 * Contracts: All selected short gates report their own result and duration; any failure returns a failing aggregate.
 * Constraints: Static checks do not build or run application tests. The manifest-driven graph gates remain global.
 */
import { spawnSync } from 'node:child_process'
import { performance } from 'node:perf_hooks'
import { resolve } from 'node:path'
import { readPlan } from '../plan/contracts.ts'
import type { StaticGates } from '../plan/contracts.ts'

const COMMANDS: readonly { gate: keyof StaticGates; script: string; args?: readonly string[] }[] = [
  { gate: 'headers', script: 'scripts/check-headers.ts' },
  { gate: 'boundaries', script: 'scripts/check-boundaries.ts' },
  { gate: 'projects', script: 'scripts/sync-projects.ts', args: ['--check'] },
  { gate: 'notices', script: 'scripts/check-notices.ts' },
  { gate: 'docs', script: 'scripts/check-docs.ts' },
  { gate: 'tooling', script: 'scripts/check/ci/tooling.ts' },
]

/** Aggregate independent static failures without suppressing later diagnostics. */
export function runStatic(gates: StaticGates, root = process.cwd()): number {
  let failures = 0
  for (const command of COMMANDS) {
    if (!gates[command.gate]) {
      process.stdout.write(`${command.gate}: not applicable to the changed inputs\n`)
      continue
    }
    const start = performance.now()
    const result = spawnSync(process.execPath, [resolve(root, command.script), ...command.args ?? []], { cwd: root, stdio: 'inherit', timeout: 180_000 })
    if (result.status !== 0) failures += 1
    process.stdout.write(`${command.gate}: ${result.status === 0 ? 'passed' : 'failed'} in ${((performance.now() - start) / 1000).toFixed(1)}s\n`)
    if (result.error !== undefined) process.stderr.write(`${command.gate}: ${result.error.message}\n`)
  }
  return failures === 0 ? 0 : 1
}

if (import.meta.main) {
  const [planPath, ...extra] = process.argv.slice(2)
  if (extra.length > 0) throw new Error('Usage: static/run.ts [plan.json]')
  const gates = planPath === undefined ? { headers: true, boundaries: true, projects: true, notices: true, docs: true, tooling: true } : readPlan(planPath).static
  process.exitCode = runStatic(gates)
}
