/**
 * Responsibilities: Unit-test the pure parts of the attach client: argument parsing, access URL parsing and token
 *   redaction, and the text rendering of every event kind.
 * Contracts: No host and no network; each function is called directly.
 * Constraints: Client test (`*.client.*`), compiled with the Node-hosted Client base.
 */
import { describe, expect, it } from 'vitest'
import { ATTACH_USAGE, parseAttachArgs } from '../src/args.ts'
import { onHost, parseAccessUrl, redactToken } from '../src/connect.ts'
import { AttachError } from '../src/errors.ts'
import { createWriter, textLines } from '../src/render.ts'

function usageError(argv: string[]): AttachError {
  try {
    parseAttachArgs(argv)
  } catch (error) {
    if (error instanceof AttachError) return error
    throw error
  }
  throw new Error(`expected ${JSON.stringify(argv)} to fail`)
}

describe('parseAttachArgs', () => {
  it('documents the root-path requirement for host access URLs', () => {
    expect(ATTACH_USAGE).toContain('path prefixes are unsupported')
  })

  it('parses a full command line with defaults filled in', () => {
    expect(parseAttachArgs(['http://127.0.0.1:3080/?token=t', '--last', '--json', '--exit-on-idle'])).toEqual({
      help: false, url: 'http://127.0.0.1:3080/?token=t', profile: 'host', reconnectTimeoutSeconds: 60,
      list: false, last: true, create: false, json: true, answer: true, exitOnIdle: true,
    })
    expect(parseAttachArgs(['--session', 's-1', '--no-answer', '--profile', 'dev', '--reconnect-timeout', '5'])).toMatchObject({
      session: 's-1', answer: false, profile: 'dev', reconnectTimeoutSeconds: 5,
    })
    expect(parseAttachArgs(['--help'])).toEqual({ help: true })
  })

  it.each([
    [['--session', 'a', '--last'], 'use at most one of --session, --last, and --new'],
    [['--new', '--last'], 'use at most one of --session, --last, and --new'],
    [['--list', '--new'], '--list does not follow a session'],
    [['--session'], '--session needs a value'],
    [['--session', '--json'], '--session needs a value'],
    [['--frobnicate'], 'unknown option --frobnicate'],
    [['http://a/?token=1', 'http://b/?token=2'], 'unexpected argument http://b/?token=2'],
    [['--reconnect-timeout', '0'], '--reconnect-timeout takes a positive number of seconds'],
    [['--profile', '../etc'], '--profile takes a profile name'],
  ])('rejects %j with exit code 2', (argv, message) => {
    const error = usageError(argv)
    expect(error.exitCode).toBe(2)
    expect(error.message).toBe(message)
  })
})

describe('parseAccessUrl and redactToken', () => {
  it('reads the origin and token from the line a host prints', () => {
    expect(parseAccessUrl('  http://127.0.0.1:3080/?token=abc-DEF_123\n')).toEqual({ origin: 'http://127.0.0.1:3080', token: 'abc-DEF_123' })
    expect(parseAccessUrl('https://host.example/?x=1&token=t')).toEqual({ origin: 'https://host.example', token: 't' })
  })

  it.each([
    ['not a url', 'the access URL is not a valid URL'],
    ['ftp://h/?token=t', 'the access URL must use http or https'],
    ['http://127.0.0.1:3080/', 'the access URL carries no token; copy the whole line the host printed'],
    ['http://127.0.0.1:3080/?token=', 'the access URL carries no token; copy the whole line the host printed'],
    ['https://games.example.com/agent/?token=t', 'the access URL must use the host root path; attach does not support path prefixes'],
  ])('rejects %j with exit code 2', (text, message) => {
    expect(() => parseAccessUrl(text)).toThrow(message)
    try { parseAccessUrl(text) } catch (error) { expect((error as AttachError).exitCode).toBe(2) }
  })

  it('rejects user info in the access URL', () => {
    expect(() => parseAccessUrl('http://user:pass@127.0.0.1:3080/?token=t')).toThrow('the access URL must not carry a user name or password')
  })

  it('keeps every request on the host origin', () => {
    expect(onHost('/api/session/list', 'http://127.0.0.1:3080').href).toBe('http://127.0.0.1:3080/api/session/list')
    expect(onHost('connect?x=1', 'http://127.0.0.1:3080').href).toBe('http://127.0.0.1:3080/connect?x=1')
    expect(() => onHost('http://evil.example/api', 'http://127.0.0.1:3080')).toThrow('refusing a request outside the host: http://evil.example')
    expect(() => onHost('//evil.example/api', 'http://127.0.0.1:3080')).toThrow('refusing a request outside the host')
  })

  it('removes the token from any text', () => {
    expect(redactToken('fetch http://h/?token=s3cret&x=1 failed')).toBe('fetch http://h/?token=[token]&x=1 failed')
    expect(redactToken('cause: s3cret was refused', 's3cret')).toBe('cause: [token] was refused')
    expect(redactToken('nothing secret here', '')).toBe('nothing secret here')
  })
})

describe('text rendering', () => {
  it('renders run events with fixed labels and indented continuation lines', () => {
    expect(textLines({ type: 'session', sessionId: 's-1', cwd: '/w' })).toEqual(['session s-1  cwd /w'])
    expect(textLines({ type: 'status', phase: 'attached', cursor: 12 })).toEqual(['-- attached at #12 --'])
    expect(textLines({ type: 'status', phase: 'turn_start', turn: 2 })).toEqual(['turn 2 >'])
    expect(textLines({ type: 'status', phase: 'step_start', turn: 2, step: 1 })).toEqual([])
    expect(textLines({ type: 'status', phase: 'turn_end', turn: 2, reason: { kind: 'completed' } })).toEqual(['turn 2 < completed'])
    expect(textLines({ type: 'status', phase: 'turn_end', turn: 3, reason: { kind: 'interrupted', detail: 'x' } })).toEqual(['turn 3 < interrupted'])
    expect(textLines({ type: 'thinking', text: 'first\nsecond' })).toEqual(['  thinking  first', '            second'])
    expect(textLines({ type: 'user', text: 'hello' })).toEqual(['  user      hello'])
    expect(textLines({ type: 'tool_call', callId: 'c', tool: 'bash', input: { command: 'ls' } })).toEqual(['  tool      bash {"command":"ls"}'])
    expect(textLines({ type: 'tool_result', callId: 'c', status: 'completed', result: '日志' })).toEqual(['  result    ok  (6 bytes)'])
    expect(textLines({ type: 'tool_result', callId: 'c', status: 'error', result: '' })).toEqual(['  result    error  (0 bytes)'])
    expect(textLines({ type: 'status', phase: 'gap', afterSeq: 10, beforeSeq: 20 })).toEqual(['-- events #11..#19 not shown --'])
    expect(textLines({ type: 'error', message: 'boom' })).toEqual(['error: boom'])
  })

  it('shortens a long tool input to one readable line', () => {
    const [line] = textLines({ type: 'tool_call', callId: 'c', tool: 'write', input: { content: 'x'.repeat(500) } })
    expect(line?.length).toBeLessThan(230)
    expect(line?.endsWith('...')).toBe(true)
  })

  it('renders approvals and questions in every state', () => {
    const approval = { type: 'approval' as const, ref: 'a1', tool: 'write', reason: 'outside the workspace' }
    expect(textLines({ ...approval, state: 'pending' })).toEqual(['? approval [a1]  write: outside the workspace   answer: y a1 / n a1'])
    expect(textLines({ ...approval, state: 'answered', outcome: 'allowed-once' })).toEqual(['  approval [a1] approved'])
    expect(textLines({ ...approval, state: 'answered', outcome: 'rejected' })).toEqual(['  approval [a1] rejected'])
    expect(textLines({ ...approval, state: 'withdrawn' })).toEqual(["  approval [a1] settled elsewhere or by the host's deadline"])
    expect(textLines({ ...approval, state: 'interrupted' })).toEqual(['  approval [a1] waits for the connection to return'])
    expect(textLines({ type: 'approval', id: 'approval-1234', state: 'asked', tool: 'write', reason: 'outside the workspace' }))
      .toEqual(['? approval [approval]  write: outside the workspace   awaiting decision'])
    expect(textLines({ type: 'approval', id: 'approval-1234', state: 'decided', outcome: 'unavailable' }))
      .toEqual(['  approval [approval] unavailable'])
    expect(textLines({
      type: 'question', ref: 'q1', state: 'pending',
      questions: [{ id: 'pm', question: 'Package manager?', options: ['pnpm (Recommended)', 'npm'], multiSelect: false }],
    })).toEqual([
      '? question [q1]  answer: a q1 <choice>[; <choice>...]',
      '  1. Package manager?',
      '       1) pnpm (Recommended)',
      '       2) npm',
    ])
  })

  it('renders terminal control characters as visible escapes in text mode', () => {
    const reason = 'review \u001b[31mwrite\u001b[0m'
    expect(textLines({ type: 'approval', ref: 'a1', tool: 'write', reason, state: 'pending' }))
      .toEqual(['? approval [a1]  write: review \\u001b[31mwrite\\u001b[0m   answer: y a1 / n a1'])
    expect(textLines({ type: 'approval', id: 'approval-1', state: 'asked', tool: 'write', reason }))
      .toEqual(['? approval [approval]  write: review \\u001b[31mwrite\\u001b[0m   awaiting decision'])
  })

  it('writes bounded JSON lines in json mode', () => {
    const chunks: string[] = []
    const writer = createWriter({ write: (chunk: string) => { chunks.push(chunk) } }, 'json')
    writer.write({ type: 'text', text: 'hi' })
    writer.write({ type: 'text', text: 'x'.repeat(10_000) })
    expect(chunks[0]).toBe('{"type":"text","text":"hi"}\n')
    expect(JSON.parse(chunks[1] ?? '')).toMatchObject({ type: 'text', truncated: true })
  })
})
