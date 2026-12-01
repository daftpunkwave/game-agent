/**
 * Responsibilities: Enforce `wc -w`-style wordcount ceilings on standing documentation listed in `scripts/doc-budgets.manifest.json`.
 * Contracts: Supports `--list` to inspect current counts; exits with code 1 when any budgeted file is missing or exceeds its ceiling.
 * Constraints: Uses Node.js built-ins only; follows the relocate-condense-raise policy in `docs/AGENTS.md`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const MANIFEST_PATH = resolve(root, 'scripts/doc-budgets.manifest.json')

function countWords(text: string): number {
  return text.split(/\s+/u).filter(Boolean).length
}

function main(): number {
  const listOnly = process.argv.includes('--list')
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Record<string, number>
  const failures: string[] = []
  const rows: string[] = []

  for (const [file, ceiling] of Object.entries(manifest)) {
    if (!Number.isInteger(ceiling) || ceiling <= 0) {
      failures.push(`${file}: invalid budget ceiling ${String(ceiling)}`)
      continue
    }
    const abs = resolve(root, file)
    if (!existsSync(abs)) {
      rows.push(`MISS  --- / ${String(ceiling)}  ${file}`)
      failures.push(`${file}: budgeted file does not exist`)
      continue
    }
    const words = countWords(readFileSync(abs, 'utf8'))
    rows.push(`${words <= ceiling ? 'ok  ' : 'OVER'}  ${String(words).padStart(5)} / ${String(ceiling).padEnd(5)}  ${file}`)
    if (words > ceiling) {
      failures.push(`${file}: ${words} words exceeds ceiling ${ceiling}; relocate or condense per docs/AGENTS.md`)
    }
  }

  if (listOnly) {
    for (const row of rows) process.stdout.write(`${row}\n`)
    return 0
  }

  for (const failure of failures) process.stderr.write(`${failure}\n`)
  process.stdout.write(`verify-doc-budgets: checked ${Object.keys(manifest).length} budgeted doc(s), ${failures.length} violation(s)\n`)
  return failures.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
