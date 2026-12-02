/**
 * Responsibilities: Specify the bounded JSON line of one run event.
 * Contracts: Per-string and per-key caps, the whole-line cap with its reductions, the depth cut, and truncation that
 *   matches Node.js `Buffer` decoding exactly, checked against a `Buffer`-based reference.
 * Constraints: Pure unit tests; the reference uses `Buffer`, which the module itself does not.
 */
import { describe, expect, it } from 'vitest'
import { boundJsonLine, MAX_EVENT_BYTES, MAX_STRING_BYTES } from '../src/index.ts'

/** The truncation the module replaced: `Buffer`-based, kept here as the reference it must match. */
function bufferTruncate(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  const decoded = Buffer.from(text, 'utf8').subarray(0, maxBytes).toString('utf8')
  return decoded.endsWith('\uFFFD') ? decoded.slice(0, -1) : decoded
}

/** The bounded value of one string under a one-byte key, so the key itself is never cut. */
function boundedText(text: string, maxBytes: number): string {
  return (JSON.parse(boundJsonLine({ s: text }, maxBytes, 1 << 20)) as { s: string }).s
}

describe('boundJsonLine', () => {
  it('keeps a small event unchanged and exports the default caps', () => {
    expect(JSON.parse(boundJsonLine({ type: 'text', text: 'ok' }))).toEqual({ type: 'text', text: 'ok' })
    expect([MAX_STRING_BYTES, MAX_EVENT_BYTES]).toEqual([8192, 32768])
  })

  it('truncates long strings and keys and flags the event', () => {
    const line = JSON.parse(boundJsonLine({ type: 'tool_call', input: { ['k'.repeat(20)]: 'v'.repeat(20) } }, 9, 4096)) as Record<string, unknown>
    expect(line).toEqual({ type: 'tool_call', input: { kkkkkkkkk: 'vvvvvvvvv' }, truncated: true })
  })

  it.each([
    ['an emoji split at the cap', `ab${'😀'.repeat(4)}`, 7],
    ['a CJK character split at the cap', '中文编码测试', 5],
    ['a leading byte order mark', `\uFEFF${'x'.repeat(20)}`, 6],
    ['a lone high surrogate', `a\uD800${'b'.repeat(10)}`, 4],
    ['a lone low surrogate', `\uDC00${'c'.repeat(10)}`, 3],
    ['a string that fits exactly', 'αβγδ', 8],
    ['an emoji pair right at the cap', '😀😀😀', 8],
  ])('truncates %s exactly as Buffer decoding does', (_label, text, maxBytes) => {
    expect(boundedText(text, maxBytes)).toBe(bufferTruncate(text, maxBytes))
  })

  it('measures UTF-8 length as Buffer does, so the cap decision matches', () => {
    for (const text of ['ascii', 'é', '中', '😀', '\uD800', '\uDC00', 'a\uD83D', '\uD83Dz']) {
      const bytes = Buffer.byteLength(text, 'utf8')
      expect(JSON.parse(boundJsonLine({ s: text }, bytes, 4096))).not.toHaveProperty('truncated')
      expect(JSON.parse(boundJsonLine({ s: text }, bytes - 1, 4096))).toHaveProperty('truncated', true)
    }
  })

  it('drops structured fields before scalars, then everything but the type, under the line cap', () => {
    expect(JSON.parse(boundJsonLine({ type: 'tool_call', callId: 'c', input: { big: 'x'.repeat(2000) } }, 4096, 64)))
      .toEqual({ type: 'tool_call', callId: 'c', truncated: true })
    expect(JSON.parse(boundJsonLine({ type: 'text', text: 'x'.repeat(2000) }, 4096, 64))).toEqual({ type: 'text', truncated: true })
  })

  it('cuts, then drops, the type when even the type-only line exceeds the cap', () => {
    const type = `tool_${'r'.repeat(40)}`
    for (const maxEventBytes of [64, 40, 30, 29, 28, 19]) {
      const line = boundJsonLine({ type, text: 'x'.repeat(200) }, 4096, maxEventBytes)
      expect(Buffer.byteLength(`${line}\n`, 'utf8')).toBeLessThanOrEqual(maxEventBytes)
      const parsed = JSON.parse(line) as Record<string, unknown>
      expect(parsed['truncated']).toBe(true)
      if (typeof parsed['type'] === 'string') expect(type.startsWith(parsed['type'])).toBe(true)
    }
    expect(JSON.parse(boundJsonLine({ type, text: 'x'.repeat(200) }, 4096, 29))).toEqual({ type: '', truncated: true })
    expect(JSON.parse(boundJsonLine({ type, text: 'x'.repeat(200) }, 4096, 28))).toEqual({ truncated: true })
    // Below 19 bytes no JSON object fits; the minimal line is returned rather than an empty one.
    expect(boundJsonLine({ type, text: 'x' }, 4096, 4)).toBe('{"truncated":true}')
    expect(JSON.parse(boundJsonLine({ type: 7, text: 'x'.repeat(200) }, 4096, 25))).toEqual({ truncated: true })
  })

  it('cuts a multibyte type without splitting a character', () => {
    const line = boundJsonLine({ type: '事件'.repeat(10), text: 'x'.repeat(200) }, 4096, 40)
    expect(Buffer.byteLength(`${line}\n`, 'utf8')).toBeLessThanOrEqual(40)
    // 40 bytes minus the newline minus `{"type":"","truncated":true}` (28) leaves 11: three 3-byte characters fit, four do not.
    expect(JSON.parse(line)).toEqual({ type: '事件事', truncated: true })
  })

  it('reserves the trailing newline inside the line cap', () => {
    const line = boundJsonLine({ type: 'text', text: 'x'.repeat(39) }, 4096, 64)
    expect(Buffer.byteLength(`${line}\n`, 'utf8')).toBeLessThanOrEqual(64)
  })

  it('cuts nesting past the depth budget and keeps a literal __proto__ key', () => {
    let deep: unknown = 'leaf'
    for (let index = 0; index < 100; index += 1) deep = [deep]
    expect(boundJsonLine({ type: 'tool_call', input: deep }, 4096, 1 << 20)).toContain('[truncated: depth]')
    const parsed = JSON.parse(boundJsonLine(JSON.parse('{"type":"tool_call","input":{"__proto__":{"polluted":true}}}') as Record<string, unknown>)) as { input: Record<string, unknown> }
    expect(Object.keys(parsed.input)).toEqual(['__proto__'])
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined()
  })
})
