/**
 * The shipped `host` profile as a real process: `game-agent --profile host` stays up on a loopback port,
 * prints and saves its access URL, refuses API calls without the exchanged cookie, serves session
 * list, create, prompt, and wait through the remote gateway against a local Messages stand-in, and
 * denies an approval nobody answers once its deadline passes so the session does not stall.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { startMockLlmServer, type MockLlmServerOptions } from '@game-agent/llm-mock-server'
import { accessFilePath } from '../src/index.ts'

/** A source launch transpiles the whole base profile before it binds. */
const READY_TIMEOUT_MS = 180_000
const TEST_TIMEOUT_MS = READY_TIMEOUT_MS + 60_000

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** How to run `game-agent --profile host`: Node arguments before the profile flags, launcher patches after. */
interface CliLaunch {
  readonly nodeArgs: string[]
  readonly patches: string[]
}

/**
 * The CLI launch: the built entry, or its source entry through tsx in an unbuilt checkout, where the
 * source-launch patch disables the Typert loader row whose generated modules exist only after a build.
 * @returns the Node arguments and launcher patches.
 */
function cliLaunch(): CliLaunch {
  const require = createRequire(import.meta.url)
  const cliDir = dirname(require.resolve('@game-agent/cli/package.json'))
  const built = join(cliDir, 'lib', 'main.js')
  if (existsSync(built)) return { nodeArgs: [built], patches: [] }
  return {
    nodeArgs: ['--conditions=@game-agent/source', '--import', import.meta.resolve('tsx/esm'), join(cliDir, 'src', 'main.ts')],
    patches: ['--patch', join(cliDir, 'src', 'sdk-source.game-agent.patch.yml')],
  }
}

/** Wait for the access URL line, failing with the captured output when the process exits first. */
function waitForAccessUrl(child: ChildProcess, output: { out: string; err: string }): Promise<URL> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => { done(new Error(`host printed no access URL\n${output.out}\n${output.err}`)) }, READY_TIMEOUT_MS)
    const check = (): void => {
      // Both lines name the profile that printed them.
      const match = /^game-agent host: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)$/m.exec(output.out)
      if (match !== null && output.out.includes('game-agent host: access URL saved to')) done(undefined, new URL(match[1]!))
    }
    const exited = (code: number | null): void => { done(new Error(`host exited (${String(code)}) before printing its access URL\n${output.out}\n${output.err}`)) }
    function done(error?: Error, url?: URL): void {
      clearTimeout(deadline)
      child.stdout?.off('data', check)
      child.off('exit', exited)
      if (error === undefined) resolve(url!)
      else reject(error)
    }
    child.stdout?.on('data', check)
    child.once('exit', exited)
    check()
  })
}

/** One running host process, its scripted model, and a plain HTTP caller of its Remote API. */
interface RunningHost {
  readonly home: string
  readonly url: URL
  readonly child: ChildProcess
  readonly model: Awaited<ReturnType<typeof startMockLlmServer>>
  call(method: string, args: Record<string, unknown>, cookie?: string): Promise<{ status: number; body: unknown }>
  /** Exchange the launch token for an API cookie that cannot answer approvals or questions. */
  passiveCookie(): Promise<string>
}

/**
 * Start `game-agent --profile host` against a scripted Messages stand-in.
 * @param model - the stand-in's script.
 * @param env - extra environment for the host process.
 * @returns the running host, stopped after the test.
 */
async function startHost(model: Omit<MockLlmServerOptions, 'apiKey'>, env: Record<string, string> = {}): Promise<RunningHost> {
  const server = await startMockLlmServer({ ...model, apiKey: 'host-profile-key' })
  cleanups.push(() => server.close())
  const home = await mkdtemp(join(tmpdir(), 'game-agent-host-profile-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))

  const launch = cliLaunch()
  const child = spawn(process.execPath, [...launch.nodeArgs, '--profile', 'host', ...launch.patches, '--port', '0'], {
    cwd: home,
    env: {
      ...process.env,
      GAME_AGENT_HOME: home,
      MODEL_NAME: 'host-profile-model',
      MODEL_BASE_URL: server.baseURL,
      MODEL_API_KEY: 'host-profile-key',
      GAME_AGENT_TELEMETRY_DISABLED: '1',
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const output = { out: '', err: '' }
  child.stdout.setEncoding('utf8').on('data', (chunk: string) => { output.out += chunk })
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => { output.err += chunk })
  cleanups.push(async () => {
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGKILL')
    await exited
  })

  const url = await waitForAccessUrl(child, output)
  const call = async (method: string, args: Record<string, unknown>, cookie?: string): Promise<{ status: number; body: unknown }> => {
    const response = await fetch(`${url.origin}/api/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...cookie === undefined ? {} : { cookie } },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args } }),
    })
    return { status: response.status, body: response.status === 200 ? await response.json() : await response.text() }
  }
  const passiveCookie = async (): Promise<string> => {
    const exchanged = await fetch(`${url.origin}/connect?token=${url.searchParams.get('token')!}&interactions=none`, { redirect: 'manual' })
    expect(exchanged.status).toBe(302)
    const cookie = exchanged.headers.get('set-cookie')?.split(';', 1)[0]
    await exchanged.text()
    expect(cookie).toBeDefined()
    return cookie!
  }
  return { home, url, child, model: server, call, passiveCookie }
}

/** Create a session and queue one prompt in it. */
async function prompt(host: RunningHost, cookie: string, text: string): Promise<string> {
  const created = await host.call('session/create', { request: { cwd: host.home } }, cookie)
  expect(created).toMatchObject({ status: 200, body: { result: { ok: true, value: { sessionId: expect.any(String) } } } })
  const sessionId = (created.body as { result: { value: { sessionId: string } } }).result.value.sessionId
  expect(await host.call('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text }] },
  }, cookie)).toMatchObject({ status: 200, body: { result: { ok: true, value: { accepted: true } } } })
  return sessionId
}

it('serves session list, create, prompt, and wait to a token-authenticated client', async () => {
  const host = await startHost({ sequence: ['success'], successText: 'host round trip ok' })
  expect(host.url.hostname).toBe('127.0.0.1')
  expect((await readFile(accessFilePath(host.home, 'host'), 'utf8')).trim()).toBe(host.url.href)

  expect((await host.call('session/list', { _request: {} })).status).toBe(401)
  const cookie = await host.passiveCookie()
  expect(await host.call('session/list', { _request: {} }, cookie)).toMatchObject({ status: 200, body: { result: { ok: true, value: { items: [] } } } })

  const sessionId = await prompt(host, cookie, 'Reply with the scripted text.')
  const waited = await host.call('session/wait', { request: { sessionId, timeoutMs: 60_000 } }, cookie)
  expect(waited).toMatchObject({ status: 200, body: { result: { ok: true, value: { reason: 'idle' } } } })
  expect(JSON.stringify(waited.body)).toContain('host round trip ok')
  expect(host.model.requests).toHaveLength(1)
  expect(host.model.requests[0]).toMatchObject({ path: '/v1/messages', body: { model: 'host-profile-model' } })

  const listed = await host.call('session/list', { _request: {} }, cookie)
  expect(listed).toMatchObject({ status: 200, body: { result: { ok: true, value: { items: [expect.objectContaining({ sessionId })] } } } })
  expect(host.child.exitCode).toBeNull()
}, TEST_TIMEOUT_MS)

it('denies an approval nobody answers once its deadline passes, and the session continues', async () => {
  // The model asks to write outside the workspace with a sandbox escalation, which needs approval.
  // No connected client can answer, so the host's approval deadline settles it.
  const host = await startHost({
    sequence: ['tool_call_success', 'success'],
    toolName: 'write',
    toolArguments: JSON.stringify({
      file_path: 'escalated.txt', content: 'x',
      sandbox_permissions: 'danger-full-access', justification: 'Exercise an approval nobody answers.',
    }),
    successText: 'continued after the approval expired',
  }, { GAME_AGENT_APPROVAL_TIMEOUT_MS: '2000' })
  const cookie = await host.passiveCookie()

  const sessionId = await prompt(host, cookie, 'Write the file.')
  const pending = await host.call('session/wait', { request: { sessionId, timeoutMs: 60_000 } }, cookie)
  expect(pending).toMatchObject({ body: { result: { ok: true, value: { reason: 'input-required', state: { pendingInput: ['approval'] } } } } })

  const started = Date.now()
  let waited = pending
  while ((waited.body as { result: { value: { reason: string } } }).result.value.reason === 'input-required' && Date.now() - started < 60_000) {
    await new Promise(resolve => setTimeout(resolve, 250))
    waited = await host.call('session/wait', { request: { sessionId, timeoutMs: 60_000 } }, cookie)
  }
  expect(waited).toMatchObject({ status: 200, body: { result: { ok: true, value: { reason: 'idle', state: { pendingInput: [] } } } } })
  expect(Date.now() - started).toBeLessThan(30_000)
  expect(JSON.stringify(waited.body)).toContain('continued after the approval expired')
  // The model was asked again after the denial, and that request carried the denial it was told about.
  expect(host.model.requests).toHaveLength(2)
  expect(JSON.stringify(host.model.requests[1]?.body)).toContain('no approval channel is available')
  expect(existsSync(join(host.home, 'escalated.txt'))).toBe(false)
}, TEST_TIMEOUT_MS)
