/**
 * Responsibilities: Implement bilingual-pair path resolution, manifest parsing, link normalization, structural signature comparison, and section-keyed hash records.
 * Contracts: Operates purely on repository paths and UTF-8 Markdown/YAML strings; throws or reports structured errors on malformed manifests, records, or mismatched structures.
 * Constraints: Uses Node.js built-ins and `scripts/markdown-parser.ts` only; enforces the pairing contract documented in `docs/i18n/README.md`.
 */
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import {
  parseMarkdownDocument,
  type MarkdownLink,
  type ParsedMarkdownDocument,
} from './markdown-parser.ts'

export interface TranslationPairPaths {
  readonly source: string
  readonly zh: string
  readonly meta: string
}

export interface TranslationSectionHashes {
  readonly en: string
  readonly zh: string
}

export type TranslationPairingRecord = ReadonlyMap<string, TranslationSectionHashes>

export interface TranslationPairingManifest {
  readonly excluded: readonly string[]
}

const KEY_LINE = /^(\/[^\s:#]*):$/
const HASH_LINE = /^ {2}(en|zh): ([0-9a-f]{16})$/

/**
 * Derive the three sibling paths for an English source Markdown document.
 */
export function translationPairPaths(anchor: string): TranslationPairPaths {
  const normalized = anchor.replaceAll('\\', '/').replace(/^\.\//, '')
  const source = normalized.endsWith('.zh.md')
    ? `${normalized.slice(0, -'.zh.md'.length)}.md`
    : normalized.endsWith('.i18n.yaml')
      ? `${normalized.slice(0, -'.i18n.yaml'.length)}.md`
      : normalized.endsWith('.md')
        ? normalized
        : `${normalized}.md`
  return {
    source,
    zh: `${source.slice(0, -'.md'.length)}.zh.md`,
    meta: `${source.slice(0, -'.md'.length)}.i18n.yaml`,
  }
}

/**
 * Parse and validate `scripts/translation-pairing.manifest.json`.
 */
export function parseTranslationPairingManifest(raw: string): TranslationPairingManifest {
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('translation-pairing.manifest.json must be a JSON object')
  }
  const record = parsed as Record<string, unknown>
  const keys = Object.keys(record)
  if (keys.some((k) => k !== 'excluded')) {
    throw new Error(`translation-pairing.manifest.json contains unsupported keys: ${keys.join(', ')}`)
  }
  const excluded = record['excluded']
  if (!Array.isArray(excluded) || !excluded.every((item): item is string => typeof item === 'string')) {
    throw new Error('translation-pairing.manifest.json: excluded must be an array of strings')
  }
  return { excluded }
}

/**
 * Whether `repoPath` matches an entry in `manifest.excluded`.
 */
export function isManifestExcluded(repoPath: string, manifest: TranslationPairingManifest): boolean {
  const base = repoPath.endsWith('.zh.md')
    ? `${repoPath.slice(0, -'.zh.md'.length)}.md`
    : repoPath.endsWith('.i18n.yaml')
      ? `${repoPath.slice(0, -'.i18n.yaml'.length)}.md`
      : repoPath
  return manifest.excluded.some((entry) => (entry.endsWith('/') ? base.startsWith(entry) : base === entry))
}

function isExternalOrPureAnchor(url: string): boolean {
  return url.startsWith('#') || url.startsWith('//') || url.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)
}

function splitUrlTarget(url: string): { readonly path: string; readonly suffix: string } {
  const idx = url.search(/[?#]/)
  if (idx === -1) return { path: url, suffix: '' }
  return { path: url.slice(0, idx), suffix: url.slice(idx) }
}

function decodePathSafe(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/**
 * Verify that the first non-empty paragraph immediately after H1 is the canonical language switcher.
 */
export function findLanguageSwitcherLink(
  parsed: ParsedMarkdownDocument,
  expectedTarget: string,
  locale: 'en' | 'zh',
): MarkdownLink | undefined {
  const h1 = parsed.headings.find((h) => h.depth === 1)
  if (h1 === undefined) return undefined
  const lines = parsed.normalized.split('\n')
  const h1LineIndex = h1.line - 1
  for (let i = h1LineIndex + 1; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim()
    if (line === '') continue
    if (line.startsWith('#')) return undefined
    const expectedLine = locale === 'en'
      ? `English | [中文](${expectedTarget})`
      : `[English](${expectedTarget}) | 中文`
    if (line !== expectedLine) return undefined
    return parsed.links.find((l) => l.line === i + 1 && l.url === expectedTarget)
  }
  return undefined
}

/**
 * Normalize relative document links inside `parsed` to English canonical `.md` targets and check locale correctness.
 */
export function inspectTranslationLinks(
  sourcePath: string,
  parsed: ParsedMarkdownDocument,
  isPairedSource: (repoPath: string) => boolean,
  fileExists: (repoPath: string) => boolean,
): {
  readonly switcherPresent: boolean
  readonly localeErrors: readonly string[]
  readonly semanticTargets: readonly string[]
  readonly normalizedText: string
} {
  const locale: 'en' | 'zh' = sourcePath.endsWith('.zh.md') ? 'zh' : 'en'
  const pair = translationPairPaths(sourcePath)
  const expectedSwitcherTarget = locale === 'en' ? posix.basename(pair.zh) : posix.basename(pair.source)
  const switcherLink = findLanguageSwitcherLink(parsed, expectedSwitcherTarget, locale)
  const switcherPresent = switcherLink !== undefined

  const localeErrors: string[] = []
  const semanticTargets: string[] = []
  const replacements: { readonly start: number; readonly end: number; readonly value: string }[] = []
  const sourceDir = posix.dirname(sourcePath)

  for (const link of parsed.links) {
    if (switcherLink !== undefined && link.line === switcherLink.line && link.startOffset === switcherLink.startOffset) {
      continue
    }
    if (isExternalOrPureAnchor(link.url)) {
      semanticTargets.push(link.url)
      continue
    }
    const { path: rawPath, suffix } = splitUrlTarget(link.url)
    if (rawPath === '') {
      semanticTargets.push(link.url)
      continue
    }
    const decoded = decodePathSafe(rawPath)
    const resolved = posix.normalize(posix.join(sourceDir, decoded))
    const canonicalSource = resolved.endsWith('.zh.md')
      ? `${resolved.slice(0, -'.zh.md'.length)}.md`
      : resolved
    if (canonicalSource.endsWith('.md') && isPairedSource(canonicalSource)) {
      const targetPair = translationPairPaths(canonicalSource)
      const expectedTargetRepoPath = locale === 'zh' ? targetPair.zh : targetPair.source
      if (resolved !== expectedTargetRepoPath && fileExists(expectedTargetRepoPath)) {
        const expectedRel = posix.relative(sourceDir, expectedTargetRepoPath)
        const expectedUrl = `${rawPath.startsWith('./') && !expectedRel.startsWith('.') ? `./${expectedRel}` : expectedRel}${suffix}`
        localeErrors.push(`${sourcePath}:${link.line}: relative link "${link.url}" should target "${expectedUrl}" for ${locale} locale`)
      }
      const canonicalRel = posix.relative(sourceDir, targetPair.source)
      const canonicalUrl = `${canonicalRel}${suffix}`
      semanticTargets.push(`${targetPair.source}${suffix}`)
      replacements.push({ start: link.startOffset, end: link.endOffset, value: canonicalUrl })
    } else {
      semanticTargets.push(`${resolved}${suffix}`)
    }
  }

  let normalizedText = parsed.normalized
  for (const rep of replacements.sort((a, b) => b.start - a.start)) {
    normalizedText = normalizedText.slice(0, rep.start) + rep.value + normalizedText.slice(rep.end)
  }

  return { switcherPresent, localeErrors, semanticTargets, normalizedText }
}

/**
 * Compare structural signatures of English and Chinese documents (frontmatter keys, headings, code blocks, tables, lists, and semantic links).
 */
export function comparePairStructure(
  enPath: string,
  enParsed: ParsedMarkdownDocument,
  enLinks: readonly string[],
  zhPath: string,
  zhParsed: ParsedMarkdownDocument,
  zhLinks: readonly string[],
): readonly string[] {
  const errors: string[] = []

  const enKeys = enParsed.frontmatter?.keys ?? []
  const zhKeys = zhParsed.frontmatter?.keys ?? []
  if (enKeys.join(',') !== zhKeys.join(',')) {
    errors.push(`${enPath} vs ${zhPath}: frontmatter keys differ ([${enKeys.join(', ')}] vs [${zhKeys.join(', ')}])`)
  }

  const enHeadings = enParsed.headings.map((h) => h.depth)
  const zhHeadings = zhParsed.headings.map((h) => h.depth)
  if (enHeadings.length !== zhHeadings.length || enHeadings.some((d, i) => d !== zhHeadings[i])) {
    errors.push(`${enPath} vs ${zhPath}: heading structure differs ([${enHeadings.join(',')}] vs [${zhHeadings.join(',')}])`)
  }

  if (enParsed.fences.length !== zhParsed.fences.length) {
    errors.push(`${enPath} vs ${zhPath}: fenced code block count differs (${enParsed.fences.length} vs ${zhParsed.fences.length})`)
  } else {
    for (let i = 0; i < enParsed.fences.length; i++) {
      const a = enParsed.fences[i]!
      const b = zhParsed.fences[i]!
      if (a.fenceChar !== b.fenceChar || a.info !== b.info || a.code !== b.code) {
        errors.push(`${enPath}:${a.line} vs ${zhPath}:${b.line}: fenced code block #${i + 1} differs`)
      }
    }
  }

  if (enParsed.tables.length !== zhParsed.tables.length) {
    errors.push(`${enPath} vs ${zhPath}: table count differs (${enParsed.tables.length} vs ${zhParsed.tables.length})`)
  } else {
    for (let i = 0; i < enParsed.tables.length; i++) {
      const a = enParsed.tables[i]!
      const b = zhParsed.tables[i]!
      if (a.columns !== b.columns || a.rows !== b.rows) {
        errors.push(`${enPath}:${a.line} vs ${zhPath}:${b.line}: table #${i + 1} dimensions differ (${a.rows}x${a.columns} vs ${b.rows}x${b.columns})`)
      }
    }
  }

  if (enParsed.lists.length !== zhParsed.lists.length) {
    errors.push(`${enPath} vs ${zhPath}: list count differs (${enParsed.lists.length} vs ${zhParsed.lists.length})`)
  } else {
    for (let i = 0; i < enParsed.lists.length; i++) {
      const a = enParsed.lists[i]!
      const b = zhParsed.lists[i]!
      if (a.ordered !== b.ordered || a.start !== b.start || a.items !== b.items) {
        errors.push(`${enPath}:${a.line} vs ${zhPath}:${b.line}: list #${i + 1} shape differs`)
      }
    }
  }

  if (enLinks.length !== zhLinks.length) {
    errors.push(`${enPath} vs ${zhPath}: link count differs (${enLinks.length} vs ${zhLinks.length})`)
  } else {
    for (let i = 0; i < enLinks.length; i++) {
      if (enLinks[i] !== zhLinks[i]) {
        errors.push(`${enPath} vs ${zhPath}: link #${i + 1} target differs ("${enLinks[i]}" vs "${zhLinks[i]}")`)
      }
    }
  }

  return errors
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section'
}

function sectionHash(lines: readonly string[]): string {
  return createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16)
}

function extractSections(normalizedText: string, switcherLineNumber: number | undefined): {
  readonly heading?: { readonly depth: number; readonly text: string }
  readonly lines: string[]
}[] {
  const parsed = parseMarkdownDocument(normalizedText)
  const fenceLines = new Set<number>()
  for (const fence of parsed.fences) {
    for (let l = fence.line; l <= fence.endLine; l++) fenceLines.add(l)
  }
  const headingByLine = new Map<number, { readonly depth: number; readonly text: string }>()
  for (const h of parsed.headings) {
    headingByLine.set(h.line, { depth: h.depth, text: h.text })
  }

  const rawLines = normalizedText.split('\n')
  const sections: { heading?: { readonly depth: number; readonly text: string }; lines: string[] }[] = [{ lines: [] }]
  const frontEnd = parsed.frontmatter === undefined ? 0 : parsed.frontmatter.bodyStartLine - 1
  for (let i = 0; i < rawLines.length; i++) {
    const lineNum = i + 1
    if (i < frontEnd) {
      const line = rawLines[i] ?? ''
      if (line.trim() !== '') sections[0]!.lines.push(line)
      continue
    }
    if (switcherLineNumber !== undefined && lineNum === switcherLineNumber) continue
    if (fenceLines.has(lineNum)) continue
    const heading = headingByLine.get(lineNum)
    if (heading !== undefined) {
      sections.push({ heading, lines: [rawLines[i] ?? ''] })
      continue
    }
    const line = rawLines[i] ?? ''
    if (line.trim() !== '') sections.at(-1)!.lines.push(line)
  }
  return sections
}

/**
 * Compute canonical section-keyed hashes for a confirmed bilingual pair.
 */
export function computePairingRecord(
  paths: TranslationPairPaths,
  enNormalizedText: string,
  enSwitcherLine: number | undefined,
  zhNormalizedText: string,
  zhSwitcherLine: number | undefined,
): TranslationPairingRecord {
  const enSections = extractSections(enNormalizedText, enSwitcherLine)
  const zhSections = extractSections(zhNormalizedText, zhSwitcherLine)
  if (enSections.length !== zhSections.length) {
    throw new Error(`${paths.source} and ${paths.zh} have mismatched heading section counts (${enSections.length} vs ${zhSections.length})`)
  }

  const record = new Map<string, TranslationSectionHashes>()
  const ancestors: { depth: number; slug: string }[] = []
  const usedKeys = new Set<string>()

  for (let i = 0; i < enSections.length; i++) {
    const enSec = enSections[i]!
    const zhSec = zhSections[i]!
    let path = '/'
    if (enSec.heading !== undefined) {
      const depth = enSec.heading.depth
      while ((ancestors.at(-1)?.depth ?? 0) >= depth) ancestors.pop()
      ancestors.push({ depth, slug: slug(enSec.heading.text) })
      path = `/${ancestors.map((a) => a.slug).join('/')}`
    }
    let key = path
    for (let repeat = 2; usedKeys.has(key); repeat++) key = `${path}~${repeat}`
    usedKeys.add(key)
    if (enSec.lines.length === 0 && zhSec.lines.length === 0) continue
    record.set(key, {
      en: sectionHash(enSec.lines),
      zh: sectionHash(zhSec.lines),
    })
  }
  return record
}

/**
 * Parse a `.i18n.yaml` consistency record file.
 */
export function parsePairingRecord(content: string): TranslationPairingRecord | undefined {
  const record = new Map<string, TranslationSectionHashes>()
  const lines = content.replaceAll('\r\n', '\n').split('\n').filter((line) => line !== '' && !line.startsWith('#'))
  if (lines.length % 3 !== 0) return undefined
  for (let i = 0; i < lines.length; i += 3) {
    const key = KEY_LINE.exec(lines[i] ?? '')?.[1]
    const enMatch = HASH_LINE.exec(lines[i + 1] ?? '')
    const zhMatch = HASH_LINE.exec(lines[i + 2] ?? '')
    if (key === undefined || record.has(key) || enMatch?.[1] !== 'en' || zhMatch?.[1] !== 'zh' || !enMatch[2] || !zhMatch[2]) {
      return undefined
    }
    record.set(key, { en: enMatch[2], zh: zhMatch[2] })
  }
  return record
}

/**
 * Render a `.i18n.yaml` consistency record file deterministically.
 */
export function renderPairingRecord(paths: TranslationPairPaths, record: TranslationPairingRecord): string {
  const header = [
    `# Bilingual-pair consistency record for ${paths.source} (docs/i18n/README.md): per heading`,
    '# section, a hash of its English and Chinese content outside fenced code blocks.',
    '# After editing either side, update the counterpart and re-record with:',
    `#   pnpm run verify:translation-pairing --write ${paths.source}`,
  ]
  const body: string[] = []
  for (const [key, hashes] of record) {
    body.push(`${key}:`, `  en: ${hashes.en}`, `  zh: ${hashes.zh}`)
  }
  return `${[...header, ...body].join('\n')}\n`
}

/**
 * Diff two pairing records, returning changed, missing, or extra section keys.
 */
export function diffPairingRecords(
  expected: TranslationPairingRecord,
  actual: TranslationPairingRecord,
): readonly string[] {
  const diffs: string[] = []
  for (const [key, exp] of expected) {
    const act = actual.get(key)
    if (act === undefined) {
      diffs.push(`${key} (missing from record)`)
      continue
    }
    if (act.en !== exp.en && act.zh !== exp.zh) diffs.push(`${key} (both en and zh changed)`)
    else if (act.en !== exp.en) diffs.push(`${key} (en changed)`)
    else if (act.zh !== exp.zh) diffs.push(`${key} (zh changed)`)
  }
  for (const key of actual.keys()) {
    if (!expected.has(key)) diffs.push(`${key} (stale section in record)`)
  }
  return diffs
}
