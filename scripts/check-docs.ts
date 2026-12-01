/**
 * Responsibilities: Run the full repository documentation gate suite in sequence and aggregate exit status.
 * Contracts: Executes translation pairing, paragraph wrap, link/anchor resolution, wordcount budgets, package README summaries, and documentation structure/metadata checks; exits with code 1 if any gate fails.
 * Constraints: Uses Node.js built-ins only; every sub-gate runs directly via `node` from the repository root.
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')

const GATES = [
  'scripts/verify-translation-pairing.ts',
  'scripts/verify-md-wrap.ts',
  'scripts/verify-md-links.ts',
  'scripts/verify-doc-budgets.ts',
  'scripts/verify-package-readme-summaries.ts',
  'scripts/verify-doc-standard.ts',
] as const

function main(): number {
  let failures = 0
  for (const gate of GATES) {
    const res = spawnSync(process.execPath, [resolve(root, gate)], {
      cwd: root,
      stdio: 'inherit',
    })
    if (res.status !== 0) failures += 1
  }
  process.stdout.write(`check:docs ran ${GATES.length} gates, ${failures} failed\n`)
  return failures === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
