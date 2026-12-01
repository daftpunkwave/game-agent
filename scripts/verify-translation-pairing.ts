/**
 * Responsibilities: Enforce complete English/Chinese bilingual pairs, language switchers, structural parity, and section-keyed `.i18n.yaml` consistency records.
 * Contracts: Supports corpus checks (`node scripts/verify-translation-pairing.ts`), status listing (`--list`), targeted pair checks, and recording (`--write --all` or `--write <pair...>`). Exits 0 when valid, 1 on pairing violations, and 2 on invalid CLI arguments.
 * Constraints: Uses Node.js built-ins only; excludes paths listed in `scripts/translation-pairing.manifest.json`.
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { posix, resolve } from 'node:path'
import { discoverDocumentationFiles, isPairingScopeCandidate } from './doc-corpus.ts'
import { parseMarkdownDocument } from './markdown-parser.ts'
import {
  comparePairStructure,
  computePairingRecord,
  diffPairingRecords,
  findLanguageSwitcherLink,
  inspectTranslationLinks,
  isManifestExcluded,
  parsePairingRecord,
  parseTranslationPairingManifest,
  renderPairingRecord,
  translationPairPaths,
} from './translation-pairing.ts'

const root = resolve(import.meta.dirname, '..')
const MANIFEST_PATH = 'scripts/translation-pairing.manifest.json'

interface CliArgs {
  readonly mode: 'check' | 'list' | 'write'
  readonly all: boolean
  readonly targets: readonly string[]
}

function parseArgs(argv: readonly string[]): CliArgs {
  let mode: 'check' | 'list' | 'write' = 'check'
  let all = false
  const targets: string[] = []
  for (const arg of argv) {
    if (arg === '--list') mode = 'list'
    else if (arg === '--write') mode = 'write'
    else if (arg === '--all') all = true
    else if (arg.startsWith('-')) throw new Error(`unknown option ${JSON.stringify(arg)}`)
    else targets.push(arg)
  }
  if (mode === 'write' && !all && targets.length === 0) {
    throw new Error('--write requires pair path arguments or --all')
  }
  if (mode === 'list' && targets.length > 0) {
    throw new Error('--list does not take target paths')
  }
  return { mode, all, targets }
}

function worktreeFileExists(repoPath: string): boolean {
  const full = resolve(root, repoPath)
  return existsSync(full) && statSync(full).isFile()
}

function main(): number {
  let args: CliArgs
  try {
    args = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`verify-translation-pairing: ${error instanceof Error ? error.message : String(error)}\n`)
    return 2
  }

  const manifest = parseTranslationPairingManifest(readFileSync(resolve(root, MANIFEST_PATH), 'utf8'))
  const isPairedSource = (repoPath: string): boolean => isPairingScopeCandidate(repoPath) && !isManifestExcluded(repoPath, manifest)
  const { pairingScopeFiles } = discoverDocumentationFiles(root)

  const anchors = new Set<string>()
  if (args.targets.length > 0) {
    for (const target of args.targets) {
      const pair = translationPairPaths(target)
      if (!isPairingScopeCandidate(pair.source) || isManifestExcluded(pair.source, manifest)) {
        process.stderr.write(`verify-translation-pairing: ${target} is not in the bilingual pairing corpus\n`)
        return 2
      }
      anchors.add(pair.source)
    }
  } else {
    for (const file of pairingScopeFiles) {
      anchors.add(translationPairPaths(file).source)
    }
  }

  const sortedAnchors = [...anchors].sort((a, b) => a.localeCompare(b))
  const errors: string[] = []
  const listLines: string[] = []
  let written = 0

  for (const source of sortedAnchors) {
    const pair = translationPairPaths(source)
    const excluded = isManifestExcluded(source, manifest)
    const hasEn = worktreeFileExists(pair.source)
    const hasZh = worktreeFileExists(pair.zh)
    const hasMeta = worktreeFileExists(pair.meta)

    if (excluded) {
      if (hasZh) errors.push(`${pair.zh}: excluded in ${MANIFEST_PATH}; remove the Chinese counterpart`)
      if (hasMeta) errors.push(`${pair.meta}: excluded in ${MANIFEST_PATH}; remove the consistency record`)
      continue
    }

    if (args.mode === 'write') {
      if (!hasEn || !hasZh) {
        if (args.targets.length > 0) {
          process.stderr.write(`verify-translation-pairing: cannot record ${source}; missing ${hasEn ? pair.zh : pair.source}\n`)
          return 2
        }
        continue
      }
      const enRaw = readFileSync(resolve(root, pair.source), 'utf8')
      const zhRaw = readFileSync(resolve(root, pair.zh), 'utf8')
      const enParsed = parseMarkdownDocument(enRaw)
      const zhParsed = parseMarkdownDocument(zhRaw)
      const enLinkInfo = inspectTranslationLinks(pair.source, enParsed, isPairedSource, worktreeFileExists)
      const zhLinkInfo = inspectTranslationLinks(pair.zh, zhParsed, isPairedSource, worktreeFileExists)
      const enSwitcher = findLanguageSwitcherLink(enParsed, posix.basename(pair.zh), 'en')
      const zhSwitcher = findLanguageSwitcherLink(zhParsed, posix.basename(pair.source), 'zh')
      const expected = computePairingRecord(
        pair,
        enLinkInfo.normalizedText,
        enSwitcher?.line,
        zhLinkInfo.normalizedText,
        zhSwitcher?.line,
      )
      const rendered = renderPairingRecord(pair, expected)
      const currentMeta = hasMeta ? readFileSync(resolve(root, pair.meta), 'utf8').replaceAll('\r\n', '\n') : undefined
      if (currentMeta !== rendered) {
        writeFileSync(resolve(root, pair.meta), rendered, 'utf8')
        written += 1
      }
      continue
    }

    if (!hasEn || !hasZh || !hasMeta) {
      const missingParts = [
        ...(hasEn ? [] : [pair.source]),
        ...(hasZh ? [] : [pair.zh]),
        ...(hasMeta ? [] : [pair.meta]),
      ]
      errors.push(`${source}: incomplete bilingual pair (missing ${missingParts.join(', ')})`)
      listLines.push(`missing      ${source}`)
      continue
    }

    const enRaw = readFileSync(resolve(root, pair.source), 'utf8')
    const zhRaw = readFileSync(resolve(root, pair.zh), 'utf8')
    const metaRaw = readFileSync(resolve(root, pair.meta), 'utf8')
    const enParsed = parseMarkdownDocument(enRaw)
    const zhParsed = parseMarkdownDocument(zhRaw)
    const enLinkInfo = inspectTranslationLinks(pair.source, enParsed, isPairedSource, worktreeFileExists)
    const zhLinkInfo = inspectTranslationLinks(pair.zh, zhParsed, isPairedSource, worktreeFileExists)
    const enSwitcher = findLanguageSwitcherLink(enParsed, posix.basename(pair.zh), 'en')
    const zhSwitcher = findLanguageSwitcherLink(zhParsed, posix.basename(pair.source), 'zh')

    const pairErrors: string[] = []
    if (!enLinkInfo.switcherPresent) {
      pairErrors.push(`${pair.source}: missing language switcher "English | [中文](${posix.basename(pair.zh)})" immediately below H1`)
    }
    if (!zhLinkInfo.switcherPresent) {
      pairErrors.push(`${pair.zh}: missing language switcher "[English](${posix.basename(pair.source)}) | 中文" immediately below H1`)
    }
    pairErrors.push(...enLinkInfo.localeErrors, ...zhLinkInfo.localeErrors)
    pairErrors.push(...comparePairStructure(pair.source, enParsed, enLinkInfo.semanticTargets, pair.zh, zhParsed, zhLinkInfo.semanticTargets))

    const actualRecord = parsePairingRecord(metaRaw)
    if (actualRecord === undefined) {
      pairErrors.push(`${pair.meta}: malformed consistency record`)
    } else if (enParsed.headings.length === zhParsed.headings.length) {
      try {
        const expectedRecord = computePairingRecord(
          pair,
          enLinkInfo.normalizedText,
          enSwitcher?.line,
          zhLinkInfo.normalizedText,
          zhSwitcher?.line,
        )
        const diffs = diffPairingRecords(expectedRecord, actualRecord)
        if (diffs.length > 0) {
          pairErrors.push(`${pair.meta}: out of sync (${diffs.join('; ')}); update counterpart and run \`pnpm run verify:translation-pairing --write ${pair.source}\``)
        }
        if (metaRaw.replaceAll('\r\n', '\n') !== renderPairingRecord(pair, actualRecord)) {
          pairErrors.push(`${pair.meta}: non-canonical formatting; run \`pnpm run verify:translation-pairing --write ${pair.source}\``)
        }
      } catch (error) {
        pairErrors.push(`${source}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }

    if (pairErrors.length > 0) {
      errors.push(...pairErrors)
      listLines.push(`out-of-sync  ${source}`)
    } else {
      listLines.push(`ok           ${source}`)
    }
  }

  if (args.mode === 'write') {
    process.stdout.write(`verify-translation-pairing: wrote ${written} record(s)\n`)
    return 0
  }
  if (args.mode === 'list') {
    for (const line of listLines) process.stdout.write(`${line}\n`)
    return 0
  }

  for (const err of errors) process.stderr.write(`${err}\n`)
  const checkedCount = sortedAnchors.filter((s) => !isManifestExcluded(s, manifest)).length
  process.stdout.write(`verify-translation-pairing: checked ${checkedCount} pair(s), ${errors.length} violation(s)\n`)
  return errors.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = main()
