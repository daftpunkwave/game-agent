/**
 * Responsibilities: Enforce the single-physical-line prose paragraph rule across all authored Markdown files.
 * Contracts: Scans authored Markdown files discovered via `doc-corpus.ts`; prints each multi-line paragraph violation and exits with code 1 when any exists.
 * Constraints: Uses Node.js built-ins and `scripts/markdown-parser.ts` only; ignores frontmatter, fenced code blocks, tables, and HTML blocks.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { discoverDocumentationFiles } from './doc-corpus.ts'
import { parseMarkdownDocument } from './markdown-parser.ts'

const root = resolve(import.meta.dirname, '..')

const EXCLUDED_FILES = new Set(['CODE_OF_CONDUCT.md', 'THIRD_PARTY_NOTICES.md'])

function isWrapScoped(file: string): boolean {
  if (EXCLUDED_FILES.has(file)) return false
  if (file.startsWith('.agents/rules/') || file.startsWith('.github/ISSUE_TEMPLATE/') || file.startsWith('.github/PULL_REQUEST_TEMPLATE/')) {
    return false
  }
  return true
}

function main(): number {
  const { allMarkdown } = discoverDocumentationFiles(root)
  const files = allMarkdown.filter(isWrapScoped)
  const violations: string[] = []

  for (const file of files) {
    const content = readFileSync(resolve(root, file), 'utf8')
    const parsed = parseMarkdownDocument(content)
    for (const v of parsed.wrappedParagraphs) {
      const preview = v.text.length > 80 ? `${v.text.slice(0, 80)}...` : v.text
      violations.push(`${file}:${v.line}: hard-wrapped prose paragraph (${preview})`)
    }
  }

  for (const v of violations) process.stderr.write(`${v}\n`)
  process.stdout.write(`verify-md-wrap: checked ${files.length} file(s), ${violations.length} violation(s)\n`)
  return violations.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
