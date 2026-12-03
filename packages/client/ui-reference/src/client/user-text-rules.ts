/**
 * Forward file and folder mention candidates in original text, without Facts or discovery.
 * The node components decide whether a candidate names an existing path.
 */
import type { UserTextRule } from '@game-agent/client-ui-conversation/client'

interface PathReferenceData {
  readonly path: string
  readonly label: string
}

declare module '@game-agent/client-ui-conversation/client' {
  interface UserTextDataMap {
    file: PathReferenceData
    folder: PathReferenceData
  }
}

/**
 * Decode the path a complete `@path` or `@"quoted path"` mention names.
 * @param mention - mention spelling starting with `@`, without trailing sentence punctuation.
 * @returns the path that file and folder nodes carry.
 */
export function mentionPath(mention: string): string {
  return mention.slice(1).replace(/^"|"$/gu, '')
}

/** Sentence punctuation that ends a prose sentence rather than an unquoted path; every member is one UTF-16 code unit. */
const TRAILING_SENTENCE_PUNCTUATION = new Set('.,;:!?，。；：！？')

/**
 * Drop sentence punctuation that follows an unquoted mention. A backward scan stays linear for a
 * mention ending in a long punctuation run; an anchored `[...]+$` pattern retries from every run start.
 * @param token - unquoted `@path` token.
 * @returns the token without its trailing sentence punctuation.
 */
function withoutTrailingPunctuation(token: string): string {
  let end = token.length
  while (end > 0 && TRAILING_SENTENCE_PUNCTUATION.has(token.charAt(end - 1))) end--
  return token.slice(0, end)
}

function nextPath(text: string, from: number, folder: boolean) {
  const tokens = /(?<!\S)(@"[^"\n]+"|@[^\s]+)/gu
  tokens.lastIndex = from
  for (let match = tokens.exec(text); match !== null; match = tokens.exec(text)) {
    const token = match[0]
    const raw = token.startsWith('@"') ? token : withoutTrailingPunctuation(token)
    if (raw.length <= 1) continue
    const path = mentionPath(raw)
    if (path.endsWith('/') !== folder) continue
    const label = path.split(/[\\/]/u).filter(Boolean).at(-1) ?? raw.slice(1)
    return { start: match.index, end: match.index + raw.length, data: { path, label } }
  }
  return undefined
}

/** Return the nearest complete file reference using original whitespace boundaries. */
export const fileReferenceRule: UserTextRule<'file'> = {
  id: 'file',
  order: 30,
  match(text, from) {
    const candidate = nextPath(text, from, false)
    return candidate === undefined ? undefined : { id: 'file', ...candidate }
  },
}

/** Return the nearest trailing-slash directory using the file-reference grammar. */
export const folderReferenceRule: UserTextRule<'folder'> = {
  id: 'folder',
  order: 30,
  match(text, from) {
    const candidate = nextPath(text, from, true)
    return candidate === undefined ? undefined : { id: 'folder', ...candidate }
  },
}
