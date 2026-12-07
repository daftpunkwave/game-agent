/**
 * Responsibilities: Run the attach command as a real process against the shipped `host` profile as a real process.
 * Contracts: Covers the main path (create a session, send a message, see the run events line by line, exit when
 *   idle), answering a forwarded approval from the terminal, and the failure paths: a rejected token, an unreachable
 *   host, an unknown session, and a missing access URL. The `--json` events of the shared types match the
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
  cleanups.push(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit')
    child.stdin.end()
    const timer = setTimeout(() => { child.kill('SIGKILL') }, 15_000)
    await exited
    clearTimeout(timer)
  })
  const exited = once(child, 'exit').then(([code]): never => {
    throw new Error(`host fixture exited with code ${String(code)} before it was ready:\n${stderr}`)
  })
  const ready = (async () => {
    for await (const line of createInterface({ input: child.stdout })) return JSON.parse(line) as { origin: string; tokenUrl: string; home: string }
    throw new Error(`host fixture closed standard output before it was ready:\n${stderr}`)
  })()
  const facts = await Promise.race([ready, exited])
  exited.catch(() => undefined)
  return { process: child, ...facts }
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
    expect(readFileSync(join(host.home, 'approved.txt'), 'utf8')).toBe('approved from the terminal')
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
