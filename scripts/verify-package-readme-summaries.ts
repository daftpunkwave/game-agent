/**
 * Responsibilities: Enforce that every English package and group README under `packages/` opens with a `## Summary` within 100 whitespace-delimited words.
 * Contracts: Scans the root `packages/README.md`, group READMEs, and subpackage READMEs; exits with code 1 on missing or oversized summaries.
 * Constraints: Uses Node.js built-ins and `scripts/markdown-parser.ts` only; mirrors `wc -w` token counting.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { extractH2SectionBody } from './markdown-parser.ts'

const root = resolve(import.meta.dirname, '..')
export const MAX_PACKAGE_README_SUMMARY_WORDS = 100

function countWords(text: string): number {
  return text.split(/\s+/u).filter(Boolean).length
}

function collectPackageReadmes(): string[] {
  const files: string[] = []
  const packagesRoot = join(root, 'packages')
  if (existsSync(join(packagesRoot, 'README.md'))) files.push('packages/README.md')
  for (const group of readdirSync(packagesRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!group.isDirectory()) continue
    const groupDir = join(packagesRoot, group.name)
    if (existsSync(join(groupDir, 'README.md'))) files.push(`packages/${group.name}/README.md`)
    for (const pkg of readdirSync(groupDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!pkg.isDirectory()) continue
      const pkgReadme = join(groupDir, pkg.name, 'README.md')
      if (existsSync(pkgReadme)) files.push(`packages/${group.name}/${pkg.name}/README.md`)
    }
  }
  return files
}

function main(): number {
  const files = collectPackageReadmes()
  const failures: string[] = []
  if (files.length === 0) failures.push('no English package READMEs found under packages/')

  for (const file of files) {
    const content = readFileSync(resolve(root, file), 'utf8').replaceAll('\r\n', '\n')
    const summary = extractH2SectionBody(content, 'Summary')
    if (summary === undefined || summary === '') {
      failures.push(`${file}: missing or empty \`## Summary\``)
      continue
    }
    const words = countWords(summary)
    if (words > MAX_PACKAGE_README_SUMMARY_WORDS) {
      failures.push(`${file}: Summary has ${words} words (limit ${MAX_PACKAGE_README_SUMMARY_WORDS}); see .agents/skills/doc-writing/SKILL.md`)
    }
  }

  for (const f of failures) process.stderr.write(`${f}\n`)
  process.stdout.write(`verify-package-readme-summaries: checked ${files.length} package README(s), ${failures.length} violation(s)\n`)
  return failures.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
