/**
 * The shipped `host` profile as a real process: `game-agent --profile host` stays up on a loopback port,
 * prints and saves its access URL, refuses API calls without the exchanged cookie, and serves session
 * list, create, prompt, and wait through the remote gateway against a local Messages stand-in.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { startMockLlmServer } from '@game-agent/llm-mock-server'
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
      const match = /^[^\n]*: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)$/m.exec(output.out)
      if (match !== null && output.out.includes('access URL saved to')) done(undefined, new URL(match[1]!))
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

it('serves session list, create, prompt, and wait to a token-authenticated client', async () => {
  const model = await startMockLlmServer({ sequence: ['success'], successText: 'host round trip ok', apiKey: 'host-profile-key' })
  cleanups.push(() => model.close())
  const home = await mkdtemp(join(tmpdir(), 'game-agent-host-profile-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))

  const launch = cliLaunch()
  const child = spawn(process.execPath, [...launch.nodeArgs, '--profile', 'host', ...launch.patches, '--port', '0'], {
    cwd: home,
    env: {
      ...process.env,
      GAME_AGENT_HOME: home,
      MODEL_NAME: 'host-profile-model',
      MODEL_BASE_URL: model.baseURL,
      MODEL_API_KEY: 'host-profile-key',
      GAME_AGENT_TELEMETRY_DISABLED: '1',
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
  expect(url.hostname).toBe('127.0.0.1')
  expect((await readFile(accessFilePath(home, 'host'), 'utf8')).trim()).toBe(url.href)

  const call = async (method: string, args: Record<string, unknown>, cookie?: string): Promise<{ status: number; body: unknown }> => {
    const response = await fetch(`${url.origin}/api/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...cookie === undefined ? {} : { cookie } },
      body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args } }),
    })
    return { status: response.status, body: response.status === 200 ? await response.json() : await response.text() }
  }

  expect((await call('session/list', { _request: {} })).status).toBe(401)
  const exchanged = await fetch(`${url.origin}/connect?token=${url.searchParams.get('token')!}&interactions=none`, { redirect: 'manual' })
  expect(exchanged.status).toBe(302)
  const cookie = exchanged.headers.get('set-cookie')?.split(';', 1)[0]
  await exchanged.text()
  expect(cookie).toBeDefined()

  expect(await call('session/list', { _request: {} }, cookie)).toMatchObject({ status: 200, body: { result: { ok: true, value: { items: [] } } } })
  const created = await call('session/create', { request: { cwd: home } }, cookie)
  expect(created).toMatchObject({ status: 200, body: { result: { ok: true, value: { sessionId: expect.any(String) } } } })
  const sessionId = (created.body as { result: { value: { sessionId: string } } }).result.value.sessionId

  expect(await call('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: 'Reply with the scripted text.' }] },
  }, cookie)).toMatchObject({ status: 200, body: { result: { ok: true, value: { accepted: true } } } })
  const waited = await call('session/wait', { request: { sessionId, timeoutMs: 60_000 } }, cookie)
  expect(waited).toMatchObject({ status: 200, body: { result: { ok: true, value: { reason: 'idle' } } } })
  expect(JSON.stringify(waited.body)).toContain('host round trip ok')
  expect(model.requests).toHaveLength(1)
  expect(model.requests[0]).toMatchObject({ path: '/v1/messages', body: { model: 'host-profile-model' } })

  const listed = await call('session/list', { _request: {} }, cookie)
  expect(listed).toMatchObject({ status: 200, body: { result: { ok: true, value: { items: [expect.objectContaining({ sessionId })] } } } })
  expect(child.exitCode).toBeNull()
}, TEST_TIMEOUT_MS)
