/**
 * Responsibilities: Serialize one run event as a bounded JSON line.
 * Contracts: `boundJsonLine` caps every string and object key at `maxStringBytes` UTF-8 bytes and the serialized line,
 *   plus the newline a writer appends, at `maxEventBytes`; any cut adds `truncated: true`. When the line is still too
 *   long, scalar fields survive and structured fields are dropped; when even those are too long, only `type` and
 *   `truncated` remain, with `type` cut or finally dropped to fit. The result fits whenever `maxEventBytes` is at least
 *   19 bytes (`{"truncated":true}` and its newline); below that no JSON object fits and that minimal line is returned.
 *   Containers nested past 64 levels are replaced by `'[truncated: depth]'`.
 * Constraints: Pure and portable: byte lengths come from the string itself and truncation from `TextEncoder` and
 *   `TextDecoder`, so the module runs in Node.js and in browsers. A split trailing multibyte character is dropped, and
 *   a leading byte order mark is kept, matching Node.js `Buffer` decoding.
 */

/** Default per-string and per-key cap applied to every bounded projected payload. */
export const MAX_STRING_BYTES = 8 * 1024

/** Default cap on one projected event's serialized bytes, newline included. */
export const MAX_EVENT_BYTES = 32 * 1024

/** Bytes every newline-delimited writer appends after one serialized event. */
const LINE_TERMINATOR_BYTES = 1

/** Maximum container depth one projected payload keeps before the tail is cut. */
const MAX_DEPTH = 64

const encoder = new TextEncoder()
// `ignoreBOM: true` keeps a leading U+FEFF in the output, as `Buffer#toString` does.
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

/** Mutable truncation state threaded through one payload bound. */
interface BoundState {
  truncated: boolean
}

/**
 * UTF-8 byte length of a string without encoding it. A lone surrogate counts as the three bytes of the U+FFFD it
 * encodes to.
 */
function utf8ByteLength(text: string): number {
  let bytes = 0
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff && (text.charCodeAt(index + 1) & 0xfc00) === 0xdc00) {
      bytes += 4
      index += 1
    } else bytes += 3
  }
  return bytes
}

/** Truncate one UTF-8 string to `maxBytes`, dropping a split trailing character. */
function truncateUtf8(text: string, maxBytes: number): string {
  const decoded = decoder.decode(encoder.encode(text).subarray(0, maxBytes))
  return decoded.endsWith('\uFFFD') ? decoded.slice(0, -1) : decoded
}

/** Cap one object key, flagging the payload when it was cut. */
function boundKey(key: string, maxBytes: number, state: BoundState): string {
  if (utf8ByteLength(key) <= maxBytes) return key
  state.truncated = true
  return truncateUtf8(key, maxBytes)
}

/** Recursively cap every string in one JSON-serializable value, keys included. */
function boundValue(value: unknown, maxBytes: number, state: BoundState, depth = 0): unknown {
  if (typeof value === 'string') {
    if (utf8ByteLength(value) <= maxBytes) return value
    state.truncated = true
    return truncateUtf8(value, maxBytes)
  }
  if (Array.isArray(value)) {
    // A legal but pathologically deep argument would otherwise recurse until the stack overflows; cut the tail at a
    // depth no real tool schema reaches.
    if (depth >= MAX_DEPTH) {
      state.truncated = true
      return '[truncated: depth]'
    }
    return value.map(item => boundValue(item, maxBytes, state, depth + 1))
  }
  if (value !== null && typeof value === 'object') {
    if (depth >= MAX_DEPTH) {
      state.truncated = true
      return '[truncated: depth]'
    }
    // A null prototype keeps a literal `__proto__` key as data instead of invoking the inherited setter, which would
    // silently drop it. Two keys that share a truncated prefix collide last-wins; only a payload naming two
    // multi-kilobyte keys can reach that.
    const bounded = Object.create(null) as Record<string, unknown>
    for (const [key, item] of Object.entries(value)) {
      bounded[boundKey(key, maxBytes, state)] = boundValue(item, maxBytes, state, depth + 1)
    }
    return bounded
  }
  return value
}

/**
 * Bound every string and key in one projected payload, adding `truncated: true` when any was cut.
 * @param event - the event payload to bound.
 * @param maxStringBytes - per-string and per-key byte cap.
 * @returns a copy with every over-long string and key truncated.
 */
function boundJsonEvent(event: Record<string, unknown>, maxStringBytes: number): Record<string, unknown> {
  const state: BoundState = { truncated: false }
  const bounded = boundValue(event, maxStringBytes, state) as Record<string, unknown>
  if (state.truncated) bounded['truncated'] = true
  return bounded
}

/**
 * Serialize one projected payload under both limits.
 * @param event - the event payload to serialize.
 * @param maxStringBytes - per-string and per-key byte cap.
 * @param maxEventBytes - cap on the serialized line plus its trailing newline.
 * @returns the bounded JSON line, without a trailing newline.
 */
export function boundJsonLine(
  event: Record<string, unknown>,
  maxStringBytes: number = MAX_STRING_BYTES,
  maxEventBytes: number = MAX_EVENT_BYTES,
): string {
  const limit = maxEventBytes - LINE_TERMINATOR_BYTES
  const bounded = boundJsonEvent(event, maxStringBytes)
  const line = JSON.stringify(bounded)
  if (utf8ByteLength(line) <= limit) return line
  const scalars = Object.create(null) as Record<string, unknown>
  for (const [key, value] of Object.entries(bounded)) {
    if (value === null || typeof value !== 'object') scalars[key] = value
  }
  scalars['truncated'] = true
  const short = JSON.stringify(scalars)
  if (utf8ByteLength(short) <= limit) return short
  return typeOnlyLine(bounded['type'], limit)
}

/** The smallest line a writer can emit: no `type`, only the truncation flag. */
const MINIMAL_LINE = JSON.stringify({ truncated: true })

/**
 * The last reduction: `type` and `truncated` only, with `type` cut further when even that line is too long. When the
 * limit cannot hold `{"type":"","truncated":true}`, the type is dropped; below the length of `{"truncated":true}` no
 * JSON object fits, and that minimal line is returned anyway, so callers must allow at least 19 bytes per line.
 */
function typeOnlyLine(type: unknown, limit: number): string {
  const full = JSON.stringify({ type, truncated: true })
  if (utf8ByteLength(full) <= limit) return full
  if (typeof type === 'string') {
    // Escaping can only grow a string, so the room left after the empty-type line bounds the raw prefix too.
    for (let room = limit - utf8ByteLength(JSON.stringify({ type: '', truncated: true })); room >= 0; room -= 1) {
      const line = JSON.stringify({ type: truncateUtf8(type, room), truncated: true })
      if (utf8ByteLength(line) <= limit) return line
    }
  }
  return MINIMAL_LINE
}
