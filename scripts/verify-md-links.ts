/**
 * Responsibilities: Verify that every relative Markdown link, image, and definition resolves to an existing file and valid heading or `<a id>` fragment.
 * Contracts: Scans all authored Markdown files in the repository; excludes external URLs (`https:`, `mailto:`, `//`) and root-absolute paths (`/`); exits with code 1 on any broken target or fragment.
 * Constraints: Uses Node.js built-ins and `scripts/markdown-parser.ts` only; caches file reads and anchor sets per run.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { discoverDocumentationFiles } from './doc-corpus.ts'
import { parseMarkdownDocument, type ParsedMarkdownDocument } from './markdown-parser.ts'

const root = resolve(import.meta.dirname, '..')

function isExternal(url: string): boolean {
  return url.startsWith('//') || url.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)
}

function decodeSafe(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function splitTarget(url: string): { readonly pathPart: string; readonly fragment: string | null } {
  const hashIdx = url.indexOf('#')
  const beforeHash = hashIdx === -1 ? url : url.slice(0, hashIdx)
  const queryIdx = beforeHash.indexOf('?')
  const rawPath = queryIdx === -1 ? beforeHash : beforeHash.slice(0, queryIdx)
  if (hashIdx === -1) return { pathPart: decodeSafe(rawPath), fragment: null }
  const afterHash = url.slice(hashIdx + 1)
  const fragQuery = afterHash.indexOf('?')
  const rawFrag = fragQuery === -1 ? afterHash : afterHash.slice(0, fragQuery)
  return { pathPart: decodeSafe(rawPath), fragment: decodeSafe(rawFrag) }
}

function main(): number {
  const { allMarkdown } = discoverDocumentationFiles(root)
  const docCache = new Map<string, ParsedMarkdownDocument>()
  const existsCache = new Map<string, boolean>()

  const pathExists = (absPath: string): boolean => {
    const cached = existsCache.get(absPath)
    if (cached !== undefined) return cached
    const ok = existsSync(absPath) && (statSync(absPath).isFile() || statSync(absPath).isDirectory())
    existsCache.set(absPath, ok)
    return ok
  }

  const parsedOf = (absPath: string): ParsedMarkdownDocument => {
    const cached = docCache.get(absPath)
    if (cached !== undefined) return cached
    const doc = parseMarkdownDocument(readFileSync(absPath, 'utf8'))
    docCache.set(absPath, doc)
    return doc
  }

  const violations: string[] = []
  for (const file of allMarkdown) {
    const absFile = resolve(root, file)
    const dir = dirname(absFile)
    const parsed = parsedOf(absFile)
    for (const link of parsed.links) {
      if (isExternal(link.url)) continue
      const { pathPart, fragment } = splitTarget(link.url)
      const resolved = pathPart === '' ? absFile : resolve(dir, pathPart)
      if (!pathExists(resolved)) {
        violations.push(`${file}:${link.line}: broken relative target "${link.url}"`)
        continue
      }
      if (fragment === null || fragment === '' || !resolved.endsWith('.md')) continue
      if (!statSync(resolved).isFile()) continue
      const targetDoc = parsedOf(resolved)
      if (!targetDoc.anchors.has(fragment)) {
        violations.push(`${file}:${link.line}: missing anchor "#${fragment}" in target "${link.url}"`)
      }
    }
  }

  for (const v of violations) process.stderr.write(`${v}\n`)
  process.stdout.write(`verify-md-links: checked ${allMarkdown.length} file(s), ${violations.length} violation(s)\n`)
  return violations.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
