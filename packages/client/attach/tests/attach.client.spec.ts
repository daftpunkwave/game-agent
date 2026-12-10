/**
 * Responsibilities: Run the attach command as a real process against the shipped `host` profile as a real process.
 * Contracts: Covers session selection, JSON and text events, approval and question answers, approval deadlines, Host
 *   restart token rotation, and connection loss. The `--json` events of the shared types match the
 *   `--profile headless --json` vocabulary.
 * Constraints: Client test (`*.client.*`); the host runs in its own process through `host-profile.host.ts`. A scripted
 *   Messages stand-in replaces the model; no external network is used. Runs the built `bin` when it exists, its source
 *   entry through tsx otherwise.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import type { SessionId } from '@game-agent/session/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectToHost, parseAccessUrl } from '../src/connect.ts'

const FIXTURE = fileURLToPath(new URL('./host-profile.host.ts', import.meta.url))
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url))
const HOST_READY_MS = 200_000
const RUN_MS = 90_000

interface Host {
  readonly process: ChildProcessWithoutNullStreams
  readonly tokenUrl: string
  readonly origin: string
  readonly home: string
  restart(): Promise<{ readonly tokenUrl: string; readonly origin: string }>
  requests(): Promise<number>
}

interface HostFixtureReply {
  readonly type: string
  readonly tokenUrl?: string
  readonly origin?: string
  readonly home?: string
  readonly requests?: number
  readonly message?: string
}

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function bootHost(model: object, env: Record<string, string> = {}): Promise<Host> {
  const child = spawn(process.execPath, ['--conditions=@game-agent/source', '--import', 'tsx/esm', FIXTURE], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ATTACH_FIXTURE_MODEL: JSON.stringify(model), ATTACH_FIXTURE_ENV: JSON.stringify(env) },
  })
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
  const replies: HostFixtureReply[] = []
  const waiters: { readonly resolve: (reply: HostFixtureReply) => void; readonly reject: (error: Error) => void; readonly timer: NodeJS.Timeout }[] = []
  let exitError: Error | undefined
  createInterface({ input: child.stdout }).on('line', line => {
    const reply = JSON.parse(line) as HostFixtureReply
    const waiter = waiters.shift()
    if (waiter === undefined) replies.push(reply)
    else {
      clearTimeout(waiter.timer)
      waiter.resolve(reply)
    }
  })
  child.once('exit', code => {
    exitError = new Error(`host fixture exited with code ${String(code)}:\n${stderr}`)
    for (const waiter of waiters.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.reject(exitError)
    }
  })
  const nextReply = (): Promise<HostFixtureReply> => {
    const queued = replies.shift()
    if (queued !== undefined) return Promise.resolve(queued)
    if (exitError !== undefined) return Promise.reject(exitError)
    return new Promise((resolve, reject) => {
      let timer: NodeJS.Timeout
      timer = setTimeout(() => {
        const index = waiters.findIndex(waiter => waiter.timer === timer)
        if (index >= 0) waiters.splice(index, 1)
        reject(new Error(`host fixture returned no response\n${stderr}`))
      }, HOST_READY_MS)
      waiters.push({ resolve, reject, timer })
    })
  }
  cleanups.push(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.stdin.end()
    const timer = setTimeout(() => { child.kill('SIGKILL') }, 15_000)
    await exited
    clearTimeout(timer)
  })
  const facts = await nextReply()
  if (facts.type !== 'ready' || facts.origin === undefined || facts.tokenUrl === undefined || facts.home === undefined) {
    throw new Error(`host fixture returned invalid startup facts: ${JSON.stringify(facts)}`)
  }
  const command = async (input: 'requests' | 'restart'): Promise<HostFixtureReply> => {
    child.stdin.write(`${input}\n`)
    const reply = await nextReply()
    if (reply.type === 'error') throw new Error(reply.message ?? 'host fixture command failed')
    return reply
  }
  return {
    process: child,
    origin: facts.origin,
    tokenUrl: facts.tokenUrl,
    home: facts.home,
    async restart() {
      const reply = await command('restart')
      if (reply.type !== 'restarted' || reply.tokenUrl === undefined || reply.origin === undefined) {
        throw new Error(`host fixture returned invalid restart facts: ${JSON.stringify(reply)}`)
      }
      return { tokenUrl: reply.tokenUrl, origin: reply.origin }
    },
    async requests() {
      const reply = await command('requests')
      if (reply.type !== 'requests' || reply.requests === undefined) throw new Error(`host fixture returned no request count: ${JSON.stringify(reply)}`)
      return reply.requests
    },
  }
}

/** The attach command: the built entry, or its source entry through tsx. */
function attachArgs(): string[] {
  const built = join(PACKAGE_DIR, 'lib', 'bin.js')
  if (existsSync(built)) return [built]
  return ['--conditions=@game-agent/source', '--import', 'tsx/esm', join(PACKAGE_DIR, 'src', 'bin.ts')]
}

interface AttachRun {
  readonly child: ChildProcessWithoutNullStreams
  readonly lines: string[]
  readonly stderr: () => string
  /** Resolves with the first stdout line matching `predicate`. */
  waitFor(predicate: (line: string) => boolean): Promise<string>
  /** Resolves with the exit code. */
  readonly exited: Promise<number | null>
}

function runAttach(args: readonly string[], env: Record<string, string> = {}): AttachRun {
  const child = spawn(process.execPath, [...attachArgs(), ...args], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, GAME_AGENT_ATTACH_URL: '', ...env },
  })
  cleanups.push(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.kill('SIGKILL')
    await exited
  })
  const lines: string[] = []
  const waiters: { predicate: (line: string) => boolean; resolve: (line: string) => void }[] = []
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
  createInterface({ input: child.stdout }).on('line', (line) => {
    lines.push(line)
    for (const waiter of [...waiters]) {
      if (!waiter.predicate(line)) continue
      waiters.splice(waiters.indexOf(waiter), 1)
      waiter.resolve(line)
    }
  })
  const exited = once(child, 'exit').then(([code]) => code as number | null)
  return {
    child,
    lines,
    stderr: () => stderr,
    exited,
    waitFor: predicate => new Promise((resolve, reject) => {
      const found = lines.find(predicate)
      if (found !== undefined) {
        resolve(found)
        return
      }
      waiters.push({ predicate, resolve })
      void exited.then(code => { reject(new Error(`attach exited (${String(code)}) first\nstdout:\n${lines.join('\n')}\nstderr:\n${stderr}`)) })
    }),
  }
}

const parsed = (lines: readonly string[]): Record<string, unknown>[] => lines.map(line => JSON.parse(line) as Record<string, unknown>)

describe('game-agent attach against a running host profile', () => {
  it('creates a session, sends a message, prints its run events, and exits when idle', async () => {
    const host = await bootHost({ sequence: ['success'], successText: 'attached round trip ok' })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('Reply with the scripted text.\n')
    expect(await run.exited).toBe(0)

    const events = parsed(run.lines)
    expect(events[0]).toMatchObject({ type: 'session', sessionId: expect.any(String) })
    expect(events[1]).toMatchObject({ type: 'status', phase: 'attached', cursor: expect.any(Number) })
    const kinds = events.slice(2).map(event => event['type'] === 'status' ? `status:${String(event['phase'])}` : String(event['type']))
    // The log records the claimed user message inside the turn's first step, so it prints there.
    expect(kinds).toEqual(['status:turn_start', 'status:step_start', 'user', 'text', 'status:step_end', 'status:turn_end'])
    expect(events).toContainEqual({ type: 'user', text: 'Reply with the scripted text.' })
    expect(events).toContainEqual({ type: 'text', text: 'attached round trip ok' })
    expect(events.at(-1)).toMatchObject({ type: 'status', phase: 'turn_end', reason: { kind: 'completed' } })
    expect(run.stderr()).toBe('')
    // The host keeps running after the client leaves.
    expect(host.process.exitCode).toBeNull()
  }, HOST_READY_MS + RUN_MS)

  it('waits for every queued message before exiting when idle', async () => {
    const host = await bootHost({ sequence: ['success', 'success', 'success'], successText: 'queued message completed' })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    run.child.stdin.write('first\nsecond\nthird\n')
    await run.waitFor(line => line.includes('"phase":"attached"'))

    expect(await run.exited).toBe(0)
    const events = parsed(run.lines)
    expect(events.filter(event => event['type'] === 'status' && event['phase'] === 'turn_end')).toHaveLength(3)
    expect(events.filter(event => event['type'] === 'user').map(event => event['text'])).toEqual(['first', 'second', 'third'])
  }, HOST_READY_MS + RUN_MS)

  it('does not wait forever when a queued message is removed before its turn', async () => {
    const host = await bootHost({
      sequence: ['slow_success'], successText: 'x'.repeat(100), chunkSize: 1, chunkDelayMs: 15,
    })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('first turn\n')
    await run.waitFor(line => line.includes('"phase":"turn_start"'))

    const control = await connectToHost(parseAccessUrl(host.tokenUrl), { interactions: 'none' })
    cleanups.push(() => control.close())
    const session = parsed(run.lines).find(event => event['type'] === 'session')
    if (typeof session?.['sessionId'] !== 'string') throw new Error('attach emitted no Session ID')
    const sessionId = session['sessionId'] as SessionId
    run.child.stdin.write('removed before its turn\n')

    await vi.waitFor(async () => {
      const state = await control.ctx.remote.session.state({ sessionId })
      if (!state.ok) throw state.error
      expect(state.value.queue?.some(item => item.content.some(block => JSON.stringify(block).includes('removed before its turn')))).toBe(true)
    })
    const state = await control.ctx.remote.session.state({ sessionId })
    if (!state.ok) throw state.error
    const queued = state.value.queue?.find(item => item.content.some(block => JSON.stringify(block).includes('removed before its turn')))
    if (queued === undefined) throw new Error('queued test message disappeared before removal')
    const removed = await control.ctx.remote.session.updateQueue({ sessionId, itemId: queued.id, action: { kind: 'remove' } })
    expect(removed.ok).toBe(true)

    await vi.waitFor(() => { expect(run.child.exitCode).not.toBeNull() }, { timeout: 5_000 })
    expect(await run.exited).toBe(1)
  }, HOST_READY_MS + RUN_MS)

  it('returns a non-zero exit code when the turn fails', async () => {
    const host = await bootHost({ sequence: ['auth_error'] })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('this turn fails\n')

    const exitCode = await run.exited
    const events = parsed(run.lines)
    expect(events.at(-1)).toMatchObject({ type: 'status', phase: 'turn_end', reason: { kind: 'error' } })
    expect(exitCode).toBe(1)
  }, HOST_READY_MS + RUN_MS)

  it('does not use a failed turn from before attach as the waited-for turn result', async () => {
    const host = await bootHost({ sequence: ['auth_error'] })
    const first = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await first.waitFor(line => line.includes('"phase":"attached"'))
    first.child.stdin.write('this earlier turn fails\n')
    expect(await first.exited).toBe(1)
    const session = parsed(first.lines).find(event => event['type'] === 'session')
    if (typeof session?.['sessionId'] !== 'string') throw new Error('attach emitted no Session ID')

    const replay = runAttach([host.tokenUrl, '--session', session['sessionId'], '--json', '--exit-on-idle'])
    replay.child.stdin.on('error', () => undefined)
    await replay.waitFor(line => line.includes('"phase":"attached"'))
    replay.child.stdin.write('/detach\n')
    expect(await replay.exited).toBe(0)
  }, HOST_READY_MS + RUN_MS)

  it('sends ordinary lines beginning with answer shortcuts when no request is pending', async () => {
    const host = await bootHost({ sequence: ['success', 'success', 'success', 'success'], successText: 'message received' })
    const run = runAttach([host.tokenUrl, '--new', '--no-answer', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('y please continue\nn = 5 is fine\na quick question about the map\nhello\n')

    expect(await run.exited).toBe(0)
    const events = parsed(run.lines)
    expect(events.filter(event => event['type'] === 'user').map(event => event['text'])).toEqual([
      'y please continue', 'n = 5 is fine', 'a quick question about the map', 'hello',
    ])
    expect(events.filter(event => event['type'] === 'error')).toEqual([])
  }, HOST_READY_MS + RUN_MS)

  it('shows a forwarded approval and runs the tool once the terminal approves it', async () => {
    const host = await bootHost({
      sequence: ['tool_call_success', 'success'],
      toolName: 'write',
      toolArguments: JSON.stringify({
        file_path: 'approved.txt', content: 'approved from the terminal',
        sandbox_permissions: 'danger-full-access', justification: 'Exercise an approval answered by attach.',
      }),
      successText: 'the approved write finished',
    })
    const run = runAttach([host.tokenUrl, '--new', '--exit-on-idle'])
    await run.waitFor(line => line.startsWith('-- attached at #'))
    run.child.stdin.write('Write the file.\n')
    const prompt = await run.waitFor(line => line.startsWith('? approval [a1]'))
    expect(prompt).toContain('write')
    run.child.stdin.write('y a1\n')
    expect(await run.exited).toBe(0)

    expect(run.lines).toContain('  approval [a1] approved')
    expect(run.lines.some(line => line.startsWith('  tool      write '))).toBe(true)
    expect(run.lines.some(line => /^ {2}result {4}ok {2}\(\d+ bytes\)$/.test(line))).toBe(true)
    expect(run.lines).toContain('  text      the approved write finished')
    expect(run.lines.filter(line => line.startsWith('? approval [a1]'))).toHaveLength(1)
    expect(readFileSync(join(host.home, 'approved.txt'), 'utf8')).toBe('approved from the terminal')
  }, HOST_READY_MS + RUN_MS)

  it('shows another Client approval outcome to both answering attaches without duplicate events', async () => {
    const host = await bootHost({
      sequence: ['tool_call_success', 'success'],
      toolName: 'write',
      toolArguments: JSON.stringify({
        file_path: 'shared-approval.txt', content: 'approved by the second Client',
        sandbox_permissions: 'danger-full-access', justification: 'Exercise another Client answering an approval.',
      }),
      successText: 'the shared approval finished',
    })
    const first = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await first.waitFor(line => line.includes('"phase":"attached"'))
    first.child.stdin.write('Write the file.\n')
    await first.waitFor(line => line.includes('"type":"approval"') && line.includes('"state":"pending"'))
    const session = parsed(first.lines).find(event => event['type'] === 'session')
    if (typeof session?.['sessionId'] !== 'string') throw new Error('attach emitted no Session ID')

    const second = runAttach([host.tokenUrl, '--session', session['sessionId'], '--json'])
    await second.waitFor(line => line.includes('"type":"approval"') && line.includes('"state":"pending"'))
    second.child.stdin.write('y a1\n')
    await second.waitFor(line => line.includes('"type":"approval"') && line.includes('"state":"answered"'))
    second.child.stdin.write('/detach\n')

    expect(await second.exited).toBe(0)
    expect(await first.exited).toBe(0)
    const firstApprovals = parsed(first.lines).filter(event => event['type'] === 'approval')
    expect(firstApprovals.filter(event => event['state'] === 'pending')).toHaveLength(1)
    expect(firstApprovals.filter(event => event['state'] === 'withdrawn')).toHaveLength(0)
    expect(firstApprovals.filter(event => event['state'] === 'decided')).toHaveLength(1)
    expect(firstApprovals.find(event => event['state'] === 'decided')).toMatchObject({ outcome: 'allowed-once' })
    const secondApprovals = parsed(second.lines).filter(event => event['type'] === 'approval')
    expect(secondApprovals.filter(event => event['state'] === 'pending')).toHaveLength(1)
    expect(secondApprovals.filter(event => event['state'] === 'answered')).toHaveLength(1)
    expect(secondApprovals.filter(event => event['state'] === 'asked' || event['state'] === 'decided')).toHaveLength(0)
  }, HOST_READY_MS + RUN_MS)

  it('shows approval outcomes to observers when the Host deadline denies the request', async () => {
    const host = await bootHost({
      sequence: ['tool_call_success', 'success'],
      toolName: 'write',
      toolArguments: JSON.stringify({
        file_path: 'observer.txt', content: 'must not be written',
        sandbox_permissions: 'danger-full-access', justification: 'Exercise an unanswered approval.',
      }),
      successText: 'continued after the approval deadline',
    }, { GAME_AGENT_APPROVAL_TIMEOUT_MS: '1000' })
    const run = runAttach([host.tokenUrl, '--new', '--no-answer', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('Write the file.\n')

    expect(await run.exited).toBe(0)
    const approvals = parsed(run.lines).filter(event => event['type'] === 'approval')
    expect(approvals).toHaveLength(2)
    const asked = approvals.find(event => event['state'] === 'asked')
    const decided = approvals.find(event => event['state'] === 'decided')
    expect(asked).toMatchObject({ id: expect.any(String), tool: 'write' })
    expect(decided).toMatchObject({ id: asked?.['id'], outcome: 'unavailable' })
    expect(run.lines.some(line => line.includes('continued after the approval deadline'))).toBe(true)
  }, HOST_READY_MS + RUN_MS)

  it('shows the Host deadline outcome to an answering client without a duplicate withdrawal', async () => {
    const host = await bootHost({
      sequence: ['tool_call_success', 'success'],
      toolName: 'write',
      toolArguments: JSON.stringify({
        file_path: 'answerer.txt', content: 'must not be written',
        sandbox_permissions: 'danger-full-access', justification: 'Exercise an unanswered approval.',
      }),
      successText: 'continued after the approval deadline',
    }, { GAME_AGENT_APPROVAL_TIMEOUT_MS: '1000' })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('Write the file.\n')
    await vi.waitFor(() => {
      const approvals = parsed(run.lines).filter(event => event['type'] === 'approval')
      expect(approvals.find(event => event['state'] === 'pending'), JSON.stringify(approvals)).toBeDefined()
    }, { timeout: 10_000 })
    await vi.waitFor(() => {
      const approvals = parsed(run.lines).filter(event => event['type'] === 'approval')
      expect(approvals.find(event => event['state'] === 'decided'), JSON.stringify(approvals)).toBeDefined()
    }, { timeout: 10_000 })

    const exitCode = await Promise.race([
      run.exited,
      new Promise<undefined>(resolve => { setTimeout(() => { resolve(undefined) }, 10_000) }),
    ])
    if (exitCode === undefined) {
      const events = parsed(run.lines)
      const sessionId = events.find(event => event['type'] === 'session')?.['sessionId']
      const control = await connectToHost(parseAccessUrl(host.tokenUrl), { interactions: 'none' })
      cleanups.push(() => control.close())
      const state = typeof sessionId === 'string' ? await control.ctx.remote.session.state({ sessionId: sessionId as SessionId }) : undefined
      throw new Error(`attach did not exit after the Host approval deadline\n${JSON.stringify({ events, state })}\n${run.stderr()}`)
    }
    expect(exitCode).toBe(0)
    const approvals = parsed(run.lines).filter(event => event['type'] === 'approval')
    expect(approvals.filter(event => event['state'] === 'pending')).toHaveLength(1)
    expect(approvals.filter(event => event['state'] === 'withdrawn')).toHaveLength(0)
    const pending = approvals.find(event => event['state'] === 'pending')
    const decided = approvals.filter(event => event['state'] === 'decided')
    expect(decided).toHaveLength(1)
    expect(decided[0]).toMatchObject({ id: pending?.['requestId'], outcome: 'unavailable' })
  }, HOST_READY_MS + RUN_MS)

  it('answers a forwarded question batch with selections and free text', async () => {
    const host = await bootHost({
      sequence: ['tool_call_success', 'success'],
      toolName: 'ask_user_question',
      toolArguments: JSON.stringify({
        questions: [
          {
            id: 'scope', question: 'Which scopes?',
            options: [{ label: 'Read' }, { label: 'Write' }], multi_select: true,
          },
          { id: 'details', question: 'Any details?' },
        ],
      }),
      successText: 'question batch answered',
    })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--exit-on-idle'])
    await run.waitFor(line => line.includes('"phase":"attached"'))
    run.child.stdin.write('Ask me about the scope.\n')
    await run.waitFor(line => line.includes('"type":"question"') && line.includes('"state":"pending"'))
    run.child.stdin.write('a q1 1,2;Only read and write are needed\n')

    expect(await run.exited).toBe(0)
    const events = parsed(run.lines)
    const questions = events.filter(event => event['type'] === 'question')
    expect(questions).toHaveLength(2)
    expect(questions[0]).toMatchObject({
      state: 'pending',
      questions: [
        { id: 'scope', options: ['Read', 'Write'], multiSelect: true },
        { id: 'details', options: [], multiSelect: false },
      ],
    })
    expect(questions[1]).toMatchObject({ state: 'answered' })
    expect(events.find(event => event['type'] === 'text')).toMatchObject({ text: 'question batch answered' })
    expect(await host.requests()).toBe(2)
  }, HOST_READY_MS + RUN_MS)

  it('times out after a Host restart and rejects the previous launch token', async () => {
    const host = await bootHost({ sequence: ['success'], successText: 'running after restart', repeatLast: true })
    const run = runAttach([host.tokenUrl, '--new', '--json', '--reconnect-timeout', '0.5'])
    await run.waitFor(line => line.includes('"phase":"attached"'))

    const restarted = await host.restart()
    expect(restarted.origin).toBe(host.origin)
    expect(new URL(restarted.tokenUrl).searchParams.get('token')).not.toBe(new URL(host.tokenUrl).searchParams.get('token'))
    expect(await run.exited).toBe(5)

    const stale = runAttach([host.tokenUrl, '--list'])
    expect(await stale.exited).toBe(3)
    expect(stale.stderr()).toContain('the host rejected the token')
    const current = runAttach([restarted.tokenUrl, '--list'])
    expect(await current.exited).toBe(0)
  }, HOST_READY_MS + RUN_MS)

  it('reports a rejected token and an unknown session without printing the token', async () => {
    const host = await bootHost({ sequence: ['success'] })
    const wrong = new URL(host.tokenUrl)
    wrong.searchParams.set('token', 'not-the-launch-token')
    const rejected = runAttach([wrong.href, '--list'])
    expect(await rejected.exited).toBe(3)
    expect(rejected.stderr()).toContain('the host rejected the token')
    expect(rejected.stderr()).not.toContain('not-the-launch-token')

    const unknown = runAttach(['--session', 'no-such-session'], { GAME_AGENT_ATTACH_URL: host.tokenUrl })
    expect(await unknown.exited).toBe(4)
    expect(unknown.stderr()).toContain('session no-such-session not found on this host')
    expect(unknown.stderr()).not.toContain(new URL(host.tokenUrl).searchParams.get('token') as string)

    const listed = runAttach(['--list', '--json'], { GAME_AGENT_HOME: host.home })
    expect(await listed.exited).toBe(0)
    expect(listed.lines).toEqual([])

    const last = runAttach([host.tokenUrl, '--last'])
    expect(await last.exited).toBe(4)
    expect(last.stderr()).toContain('no eligible session for --last')
  }, HOST_READY_MS + RUN_MS)
})

describe('game-agent attach without a host', () => {
  it('reports an unreachable host and a missing access URL', async () => {
    const unreachable = runAttach(['http://127.0.0.1:9/?token=secret-token', '--list'])
    expect(await unreachable.exited).toBe(3)
    expect(unreachable.stderr()).toContain('cannot reach http://127.0.0.1:9')
    expect(unreachable.stderr()).not.toContain('secret-token')

    const home = await mkdtemp(join(tmpdir(), 'game-agent-attach-empty-'))
    cleanups.push(() => rm(home, { recursive: true, force: true }))
    const missing = runAttach(['--last'], { GAME_AGENT_HOME: home })
    expect(await missing.exited).toBe(2)
    expect(missing.stderr()).toContain('no access URL')
    expect(missing.stderr()).toContain(join(home, 'attach', 'host.url'))

    const usage = runAttach(['--new', '--last'])
    expect(await usage.exited).toBe(2)
    expect(usage.stderr()).toContain('use at most one of --session, --last, and --new')
  }, 60_000)
})
