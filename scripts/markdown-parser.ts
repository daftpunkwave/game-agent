/**
 * Responsibilities: Parse Markdown structure (frontmatter, headings, fenced code blocks, tables, lists, links, anchors, and paragraphs) using Node.js built-ins only.
 * Contracts: Deterministic GFM-compatible line-oriented parser shared by all repository documentation gates; handles CRLF/LF inputs uniformly after normalization to LF.
 * Constraints: Uses no external npm packages; ignores constructs inside fenced code blocks and inline code spans where appropriate.
 */

export interface FrontmatterBlock {
  readonly keys: readonly string[]
  readonly fields: ReadonlyMap<string, string>
  readonly raw: string
  readonly bodyStartLine: number
  readonly bodyOffset: number
}

export interface MarkdownHeading {
  readonly depth: 1 | 2 | 3 | 4 | 5 | 6
  readonly line: number
  readonly raw: string
  readonly text: string
}

export interface MarkdownFence {
  readonly line: number
  readonly endLine: number
  readonly fenceChar: '`' | '~'
  readonly info: string
  readonly code: string
  readonly closed: boolean
}

export interface MarkdownTable {
  readonly line: number
  readonly columns: number
  readonly rows: number
}

export interface MarkdownList {
  readonly line: number
  readonly ordered: boolean
  readonly start: number
  readonly items: number
}

export interface MarkdownLink {
  readonly line: number
  readonly startOffset: number
  readonly endOffset: number
  readonly url: string
  readonly kind: 'link' | 'image' | 'definition'
}

export interface MarkdownParagraphViolation {
  readonly line: number
  readonly text: string
}

export interface ParsedMarkdownDocument {
  readonly normalized: string
  readonly frontmatter: FrontmatterBlock | undefined
  readonly headings: readonly MarkdownHeading[]
  readonly fences: readonly MarkdownFence[]
  readonly tables: readonly MarkdownTable[]
  readonly lists: readonly MarkdownList[]
  readonly links: readonly MarkdownLink[]
  readonly anchors: ReadonlySet<string>
  readonly wrappedParagraphs: readonly MarkdownParagraphViolation[]
}

const FENCE_OPEN = /^( {0,3})(`{3,}|~{3,})(.*)$/
const ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*#*$/
const SETEXT_HEADING = /^ {0,3}(=+|-+)[ \t]*$/
const HORIZONTAL_RULE = /^ {0,3}(?:(\*[ \t]*){3,}|(-[ \t]*){3,}|(_[ \t]*){3,})$/
const UNORDERED_LIST_ITEM = /^( {0,3})[-+*][ \t]+(.*)$/
const ORDERED_LIST_ITEM = /^( {0,3})(\d{1,9})[.)][ \t]+(.*)$/
const TABLE_SEPARATOR = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$|^[ \t]*\|[ \t]*:?-{3,}:?[ \t]*\|[ \t]*$/
const DEFINITION_LINE = /^ {0,3}\[([^\]]+)\]:[ \t]*(?:<([^>\n]+)>|([^\s]+))/

/**
 * Split optional leading YAML frontmatter (`---\n...\n---`) from a normalized LF document.
 */
export function splitFrontmatter(normalized: string): FrontmatterBlock | undefined {
  if (!normalized.startsWith('---\n')) return undefined
  const lines = normalized.split('\n')
  let closingIndex = -1
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      closingIndex = i
      break
    }
  }
  if (closingIndex === -1) return undefined

  const rawLines = lines.slice(1, closingIndex)
  const keys: string[] = []
  const fields = new Map<string, string>()
  for (const rawLine of rawLines) {
    const match = /^([a-zA-Z0-9_-]+):(.*)$/.exec(rawLine)
    if (match?.[1] !== undefined) {
      const key = match[1]
      let value = (match[2] ?? '').trim()
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1)
      }
      keys.push(key)
      fields.set(key, value)
    }
  }
  const bodyOffset = lines.slice(0, closingIndex + 1).join('\n').length + (closingIndex + 1 < lines.length ? 1 : 0)
  return {
    keys,
    fields,
    raw: rawLines.join('\n'),
    bodyStartLine: closingIndex + 2,
    bodyOffset,
  }
}

/**
 * Strip inline Markdown formatting (`code`, `[text](url)`, `**bold**`, `*em*`, HTML tags) to compute GitHub heading text.
 */
export function renderedHeadingText(rawHeadingText: string): string {
  let text = rawHeadingText.trim()
  // Replace inline images and links with their visible label text.
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  text = text.replace(/\[([^\]]+)\]\[[^\]]*\]/g, '$1')
  // Strip HTML tags/comments inside heading text.
  text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '')
  // Unwrap inline code and emphasis markers without removing literal characters inside code.
  text = text.replace(/`([^`]*)`/g, '$1')
  text = text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1')
  text = text.replace(/\*([^*]+)\*/g, '$1').replace(/_([^_]+)_/g, '$1')
  return text.trim()
}

/**
 * Compute GitHub's heading anchor slug from rendered heading text.
 */
export function githubSlug(rendered: string): string {
  return rendered.toLowerCase().replace(/[^\p{L}\p{N}_ -]/gu, '').replaceAll(' ', '-')
}

function maskInlineCode(line: string): string {
  let out = ''
  let i = 0
  while (i < line.length) {
    if (line[i] === '`') {
      let tickLen = 1
      while (line[i + tickLen] === '`') tickLen += 1
      const closeIndex = line.indexOf('`'.repeat(tickLen), i + tickLen)
      if (closeIndex !== -1) {
        out += ' '.repeat(closeIndex + tickLen - i)
        i = closeIndex + tickLen
        continue
      }
    }
    out += line[i]
    i += 1
  }
  return out
}

function scanInlineLinksInLine(
  line: string,
  lineNumber: number,
  lineStartOffset: number,
  links: MarkdownLink[],
): void {
  const masked = maskInlineCode(line)
  let i = 0
  while (i < masked.length) {
    const isImage = masked[i] === '!' && masked[i + 1] === '['
    if (!isImage && masked[i] !== '[') {
      i += 1
      continue
    }
    if (i > 0 && masked[i - 1] === '\\') {
      i += 1
      continue
    }
    const bracketStart = isImage ? i + 1 : i
    let depth = 0
    let j = bracketStart
    while (j < masked.length) {
      if (masked[j] === '\\') {
        j += 2
        continue
      }
      if (masked[j] === '[') depth += 1
      else if (masked[j] === ']') {
        depth -= 1
        if (depth === 0) break
      }
      j += 1
    }
    if (j >= masked.length || masked[j + 1] !== '(') {
      i += 1
      continue
    }
    let urlStart = j + 2
    while (urlStart < line.length && (line[urlStart] === ' ' || line[urlStart] === '\t')) urlStart += 1
    if (line[urlStart] === '<') {
      const closeAngle = line.indexOf('>', urlStart + 1)
      if (closeAngle !== -1) {
        const closeParen = line.indexOf(')', closeAngle + 1)
        if (closeParen !== -1) {
          links.push({
            line: lineNumber,
            startOffset: lineStartOffset + urlStart + 1,
            endOffset: lineStartOffset + closeAngle,
            url: line.slice(urlStart + 1, closeAngle),
            kind: isImage ? 'image' : 'link',
          })
          i = closeParen + 1
          continue
        }
      }
    }
    let parenDepth = 0
    let k = urlStart
    let urlEnd = -1
    let closeParen = -1
    while (k < line.length) {
      const ch = line[k]
      if (ch === '\\') {
        k += 2
        continue
      }
      if (ch === '(') parenDepth += 1
      else if (ch === ')') {
        if (parenDepth === 0) {
          if (urlEnd === -1) urlEnd = k
          closeParen = k
          break
        }
        parenDepth -= 1
      } else if ((ch === ' ' || ch === '\t') && parenDepth === 0 && urlEnd === -1) {
        urlEnd = k
      }
      k += 1
    }
    if (closeParen !== -1 && urlEnd !== -1 && urlEnd > urlStart) {
      links.push({
        line: lineNumber,
        startOffset: lineStartOffset + urlStart,
        endOffset: lineStartOffset + urlEnd,
        url: line.slice(urlStart, urlEnd),
        kind: isImage ? 'image' : 'link',
      })
      i = closeParen + 1
      continue
    }
    i += 1
  }
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.includes('|') && !trimmed.startsWith('>')
}

/**
 * Parse a Markdown document into structural elements used across doc gates.
 */
export function parseMarkdownDocument(source: string): ParsedMarkdownDocument {
  const normalized = source.replaceAll('\r\n', '\n')
  const frontmatter = splitFrontmatter(normalized)
  const lines = normalized.split('\n')

  const lineOffsets: number[] = []
  let running = 0
  for (const line of lines) {
    lineOffsets.push(running)
    running += line.length + 1
  }

  const headings: MarkdownHeading[] = []
  const fences: MarkdownFence[] = []
  const tables: MarkdownTable[] = []
  const lists: MarkdownList[] = []
  const links: MarkdownLink[] = []
  const anchors = new Set<string>()
  const anchorOccurrences = new Map<string, number>()
  const wrappedParagraphs: MarkdownParagraphViolation[] = []

  const startIdx = frontmatter === undefined ? 0 : frontmatter.bodyStartLine - 1
  let i = startIdx
  let inHtmlComment = false
  let inDetailsBlock = false

  const recordHeading = (depth: 1 | 2 | 3 | 4 | 5 | 6, lineNumber: number, raw: string, textContent: string): void => {
    const text = renderedHeadingText(textContent)
    headings.push({ depth, line: lineNumber, raw, text })
    const base = githubSlug(text)
    let candidate = base
    let count = anchorOccurrences.get(base) ?? 0
    while (anchors.has(candidate)) {
      count += 1
      candidate = `${base}-${count}`
    }
    anchorOccurrences.set(base, count)
    anchors.add(candidate)
  }

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const lineNumber = i + 1
    const trimmed = line.trim()

    // 1. Fenced code block
    const fenceMatch = FENCE_OPEN.exec(line)
    if (fenceMatch?.[2] !== undefined) {
      const fenceSeq = fenceMatch[2]
      const fenceChar = fenceSeq[0] as '`' | '~'
      const fenceLen = fenceSeq.length
      const info = (fenceMatch[3] ?? '').trim()
      if (!(fenceChar === '`' && info.includes('`'))) {
        const bodyLines: string[] = []
        let j = i + 1
        let closed = false
        while (j < lines.length) {
          const candidate = lines[j] ?? ''
          const closeMatch = new RegExp(`^ {0,3}${fenceChar}{${fenceLen},}[ \\t]*$`).exec(candidate)
          if (closeMatch !== null) {
            closed = true
            break
          }
          bodyLines.push(candidate)
          j += 1
        }
        const endLine = closed ? j + 1 : lines.length
        fences.push({
          line: lineNumber,
          endLine,
          fenceChar,
          info,
          code: bodyLines.join('\n'),
          closed,
        })
        i = closed ? j + 1 : lines.length
        continue
      }
    }

    // Track multi-line HTML comments for anchor exclusion.
    if (inHtmlComment) {
      if (line.includes('-->')) inHtmlComment = false
      i += 1
      continue
    }
    if (trimmed.startsWith('<!--')) {
      if (!trimmed.includes('-->')) inHtmlComment = true
      i += 1
      continue
    }

    // Track <details> / <summary> tags cleanly without confusing paragraphs.
    if (/^<\/?(?:details|summary)\b/i.test(trimmed)) {
      if (/^<details\b/i.test(trimmed)) inDetailsBlock = true
      if (/^<\/details>/i.test(trimmed)) inDetailsBlock = false
      i += 1
      continue
    }

    // Extract explicit <a id="..."> anchors outside comments and code fences.
    const withoutComments = line.replace(/<!--[\s\S]*?-->/g, '')
    for (const m of withoutComments.matchAll(/<a\s+id="([^"]+)"/g)) {
      if (m[1] !== undefined) anchors.add(m[1])
    }

    // Skip blank lines and VitePress/custom container delimiters.
    if (trimmed === '' || trimmed.startsWith(':::')) {
      i += 1
      continue
    }

    // 2. Standalone HTML block tags (<table ...>...</table>, <a id="..."></a>, <img ...>)
    if (/^<(?:table|thead|tbody|tr|th|td|div|p|br|hr|a|img)\b/i.test(trimmed) || /^<\/(?:table|thead|tbody|tr|th|td|div|p|a)>/i.test(trimmed)) {
      scanInlineLinksInLine(line, lineNumber, lineOffsets[i] ?? 0, links)
      i += 1
      continue
    }

    // 3. Reference-style link definition
    const defMatch = DEFINITION_LINE.exec(line)
    if (defMatch !== null) {
      const url = defMatch[2] ?? defMatch[3] ?? ''
      const urlIndex = line.indexOf(url, line.indexOf(':'))
      links.push({
        line: lineNumber,
        startOffset: (lineOffsets[i] ?? 0) + urlIndex,
        endOffset: (lineOffsets[i] ?? 0) + urlIndex + url.length,
        url,
        kind: 'definition',
      })
      i += 1
      continue
    }

    // 4. ATX heading
    const atxMatch = ATX_HEADING.exec(line)
    if (atxMatch?.[1] !== undefined) {
      const depth = atxMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6
      const textContent = (atxMatch[2] ?? '').replace(/[ \t]+#+[ \t]*$/, '').trim()
      recordHeading(depth, lineNumber, line, textContent)
      scanInlineLinksInLine(line, lineNumber, lineOffsets[i] ?? 0, links)
      i += 1
      continue
    }

    // 5. Horizontal rule
    if (HORIZONTAL_RULE.test(line)) {
      i += 1
      continue
    }

    // 6. GFM table (header line + separator line)
    if (isTableRow(line) && i + 1 < lines.length && TABLE_SEPARATOR.test((lines[i + 1] ?? '').trim())) {
      const headerCells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|')
      const columns = headerCells.length
      scanInlineLinksInLine(line, lineNumber, lineOffsets[i] ?? 0, links)
      let j = i + 2
      let dataRows = 0
      while (j < lines.length) {
        const rowLine = lines[j] ?? ''
        if (rowLine.trim() === '' || !isTableRow(rowLine)) break
        scanInlineLinksInLine(rowLine, j + 1, lineOffsets[j] ?? 0, links)
        dataRows += 1
        j += 1
      }
      tables.push({ line: lineNumber, columns, rows: dataRows + 1 })
      i = j
      continue
    }

    // 7. Blockquote
    if (/^ {0,3}>/.test(line)) {
      scanInlineLinksInLine(line, lineNumber, lineOffsets[i] ?? 0, links)
      i += 1
      continue
    }

    // 8. List block (top-level or nested list items)
    const unorderedMatch = UNORDERED_LIST_ITEM.exec(line)
    const orderedMatch = ORDERED_LIST_ITEM.exec(line)
    if (unorderedMatch !== null || orderedMatch !== null) {
      const ordered = orderedMatch !== null
      const start = ordered ? Number.parseInt(orderedMatch[2] ?? '1', 10) : 1
      const baseIndent = (unorderedMatch?.[1] ?? orderedMatch?.[1] ?? '').length
      let items = 0
      let j = i
      while (j < lines.length) {
        const cur = lines[j] ?? ''
        const curTrim = cur.trim()
        if (curTrim === '') {
          const next = lines[j + 1] ?? ''
          if (!UNORDERED_LIST_ITEM.test(next) && !ORDERED_LIST_ITEM.test(next) && !/^[ \t]{2,}/.test(next)) break
          j += 1
          continue
        }
        const curFence = FENCE_OPEN.exec(cur)
        if (curFence?.[2] !== undefined) break
        const u = UNORDERED_LIST_ITEM.exec(cur)
        const o = ORDERED_LIST_ITEM.exec(cur)
        if (u !== null && (u[1] ?? '').length === baseIndent && !ordered) {
          items += 1
          scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
          j += 1
          continue
        }
        if (o !== null && (o[1] ?? '').length === baseIndent && ordered) {
          items += 1
          scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
          j += 1
          continue
        }
        if (/^[ \t]{2,}/.test(cur)) {
          // Check nested list items, indented code fences/tables, or continuation lines inside a list item.
          const curTrimmed = cur.trim()
          if (TABLE_SEPARATOR.test(curTrimmed) || (isTableRow(cur) && j + 1 < lines.length && TABLE_SEPARATOR.test((lines[j + 1] ?? '').trim()))) {
            scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
            j += 1
            continue
          }
          if (/^[ \t]*```/.test(cur)) {
            scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
            j += 1
            while (j < lines.length && !/^[ \t]*```/.test(lines[j] ?? '')) j += 1
            j += 1
            continue
          }
          scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
          const prevLine = lines[j - 1] ?? ''
          const prevIsListHeader = UNORDERED_LIST_ITEM.test(prevLine) || ORDERED_LIST_ITEM.test(prevLine)
          const curIsNestedList = /^[ \t]+(?:[-+*]|\d+[.)])[ \t]+/.test(cur)
          if (!curIsNestedList && !prevIsListHeader && prevLine.trim() !== '' && !inDetailsBlock && !isTableRow(cur) && !isTableRow(prevLine)) {
            wrappedParagraphs.push({ line: j, text: prevLine.trim() })
          }
          j += 1
          continue
        }
        break
      }
      lists.push({ line: lineNumber, ordered, start, items })
      i = j
      continue
    }

    // 9. Setext heading vs multi-line paragraph
    const paraStartLine = lineNumber
    const paraFirstText = trimmed
    let paraLines = 0
    let j = i
    while (j < lines.length) {
      const cur = lines[j] ?? ''
      const curTrim = cur.trim()
      if (curTrim === '') break
      if (j > i) {
        const setext = SETEXT_HEADING.exec(cur)
        if (setext?.[1] !== undefined && paraLines === 1) {
          const depth = setext[1].startsWith('=') ? 1 : 2
          recordHeading(depth, paraStartLine, line, paraFirstText)
          j += 1
          paraLines = 0
          break
        }
        if (
          FENCE_OPEN.test(cur) ||
          ATX_HEADING.test(cur) ||
          HORIZONTAL_RULE.test(cur) ||
          UNORDERED_LIST_ITEM.test(cur) ||
          ORDERED_LIST_ITEM.test(cur) ||
          /^ {0,3}>/.test(cur) ||
          curTrim.startsWith(':::') ||
          curTrim.startsWith('<!--') ||
          /^<\/?(?:details|summary)\b/i.test(curTrim)
        ) {
          break
        }
      }
      scanInlineLinksInLine(cur, j + 1, lineOffsets[j] ?? 0, links)
      paraLines += 1
      j += 1
    }
    if (paraLines > 1) {
      wrappedParagraphs.push({ line: paraStartLine, text: paraFirstText })
    }
    i = j
  }

  return {
    normalized,
    frontmatter,
    headings,
    fences,
    tables,
    lists,
    links,
    anchors,
    wrappedParagraphs,
  }
}

/**
 * Extract the H2 section body for `headingText` (plain text, without leading `## `) from normalized Markdown.
 */
export function extractH2SectionBody(normalized: string, headingText: string): string | undefined {
  const escaped = headingText.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  const match = new RegExp(`^## ${escaped}\\s*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'mu').exec(normalized)
  return match?.[1]?.trim()
}
