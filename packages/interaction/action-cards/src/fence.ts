/** Find the fenced blocks of answer text that offer action cards. */
import type { ActionCardFence } from './types.ts'

/** Language of a block that offers a card, matched after lowercasing, as the Chat client dispatches fences. */
export const ACTION_CARD_FENCE: ActionCardFence = 'action-card'

/** Code points that end a line for `.` and `$` in a regular expression; they can remain inside a `\n`-split line. */
const LINE_TERMINATORS = /[\r\u2028\u2029]/u

/** Up to three spaces, optionally the marker of the list item the fence starts, then the fence and its info string. */
interface Opening {
  readonly indent: string
  readonly item: string | undefined
  readonly marker: string
  readonly info: string
}

/** Length of the run of `char` in `line` starting at `from`. */
function runLength(line: string, from: number, char: string): number {
  let end = from
  while (line[end] === char) end += 1
  return end - from
}

/** A list item marker (`-`, `+`, `*`, or 1–9 digits with `.` or `)`) and its 1–4 following spaces at `from`. */
function listItemAt(line: string, from: number): string | undefined {
  let end = from
  const first = line[end]
  if (first === '-' || first === '+' || first === '*') {
    end += 1
  } else {
    let digits = 0
    while (digits < 9 && line[end + digits] !== undefined && line[end + digits]! >= '0' && line[end + digits]! <= '9') digits += 1
    if (digits === 0 || (line[end + digits] !== '.' && line[end + digits] !== ')')) return undefined
    end += digits + 1
  }
  const spaces = runLength(line, end, ' ')
  if (spaces === 0) return undefined
  return line.slice(from, end + Math.min(spaces, 4))
}

/**
 * The fence a line opens, parsed in one pass. A line that still contains a line terminator after the `\n` split never
 * opens a fence, matching the anchored pattern `^( {0,3})((?:[-+*]|\d{1,9}[.)]) {1,4})?(`{3,}|~{3,})(.*)$` it replaces.
 */
function openingOf(line: string): Opening | undefined {
  if (LINE_TERMINATORS.test(line)) return undefined
  const indent = line.slice(0, Math.min(runLength(line, 0, ' '), 3))
  const fenceAt = (start: number, item: string | undefined): Opening | undefined => {
    const char = line[start]
    if (char !== '`' && char !== '~') return undefined
    const length = runLength(line, start, char)
    if (length < 3) return undefined
    return { indent, item, marker: line.slice(start, start + length), info: line.slice(start + length) }
  }
  const item = listItemAt(line, indent.length)
  return (item === undefined ? undefined : fenceAt(indent.length + item.length, item)) ?? fenceAt(indent.length, undefined)
}

/** An open fence: its closing line, its content indentation and, for a card block, the content read so far. */
interface OpenFence {
  readonly closing: RegExp
  readonly outdent: RegExp
  readonly content: string[] | undefined
}

/** Lowercased leading letters, digits, `_` and `-` of an info string's first word. */
function languageOf(info: string): string {
  const trimmed = info.trim()
  let end = 0
  while (end < trimmed.length && /[\w-]/u.test(trimmed[end]!)) end += 1
  return trimmed.slice(0, end).toLowerCase()
}

/** The fence a line opens, or undefined when the line opens none. */
function opened(line: string): OpenFence | undefined {
  const opening = openingOf(line)
  if (opening === undefined) return undefined
  const { indent, item, marker, info } = opening
  if (marker.startsWith('`') && info.includes('`')) return undefined
  // In a list item, content lines and the closing line are indented from the item's content column.
  const width = indent.length + (item?.length ?? 0)
  const closingIndent = (item === undefined ? 0 : width) + 3
  return {
    closing: new RegExp(`^ {0,${String(closingIndent)}}${marker.charAt(0)}{${String(marker.length)},}[ \\t]*$`, 'u'),
    outdent: new RegExp(`^ {0,${String(width)}}`, 'u'),
    content: languageOf(info) === ACTION_CARD_FENCE ? [] : undefined,
  }
}

/**
 * Contents of the fenced code blocks whose language is {@link ACTION_CARD_FENCE}, in text order.
 * A fence opens with at least three backticks or tildes after at most three spaces, optionally followed by the marker of
 * the list item it starts. It closes at a line of the same character at least as long, indented at most three spaces
 * past the list item's content column or, outside a list item, the line start; an unclosed fence runs to the end of the
 * text. Content lines lose up to the opening's indentation, marker included. Fences in block quotes or indented four or
 * more spaces are not read.
 * @param text - one text block of an assistant message.
 * @returns the blocks' contents.
 */
export function actionCardFences(text: string): string[] {
  const found: string[] = []
  let fence: OpenFence | undefined
  for (const line of text.split(/\r?\n/u)) {
    if (fence === undefined) {
      fence = opened(line)
    } else if (fence.closing.test(line)) {
      if (fence.content !== undefined) found.push(fence.content.join('\n'))
      fence = undefined
    } else {
      fence.content?.push(line.replace(fence.outdent, ''))
    }
  }
  if (fence?.content !== undefined) found.push(fence.content.join('\n'))
  return found
}
