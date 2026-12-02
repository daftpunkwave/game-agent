/**
 * Responsibilities: Test fixture that runs the shipped `host` profile as a real process for Client tests.
 * Contracts: Starts a scripted Messages stand-in (options from `ATTACH_FIXTURE_MODEL`, JSON) and
 *   `game-agent --profile host --port 0` in a fresh `GAME_AGENT_HOME` (extra environment from `ATTACH_FIXTURE_ENV`,
 *   JSON). Prints one JSON line `{ origin, tokenUrl, home }` once the host has printed and saved its access URL.
 *   Each later standard-input line `requests` answers with one JSON line `{ requests }`, the number of model
 *   requests so far. When standard input ends it stops the host, closes the stand-in, removes the home, and exits.
 * Constraints: Runs in its own process because Client tests cannot load Host packages; started through tsx with the
 *   source condition, and launches the built CLI when it exists, its source entry otherwise.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { startMockLlmServer, type MockLlmServerOptions } from '@game-agent/llm-mock-server'

const READY_TIMEOUT_MS = 180_000
const API_KEY = 'attach-fixture-key'

const model = JSON.parse(process.env['ATTACH_FIXTURE_MODEL'] ?? '{}') as Omit<MockLlmServerOptions, 'apiKey'>
const extraEnv = JSON.parse(process.env['ATTACH_FIXTURE_ENV'] ?? '{}') as Record<string, string>

const server = await startMockLlmServer({ ...model, apiKey: API_KEY })
const home = await mkdtemp(join(tmpdir(), 'game-agent-attach-host-'))

const require = createRequire(import.meta.url)
const cliDir = dirname(require.resolve('@game-agent/cli/package.json'))
const built = join(cliDir, 'lib', 'main.js')
const args = existsSync(built)
  ? [built, '--profile', 'host', '--port', '0']
  : [
      '--conditions=@game-agent/source', '--import', import.meta.resolve('tsx/esm'), join(cliDir, 'src', 'main.ts'),
      '--profile', 'host', '--patch', join(cliDir, 'src', 'sdk-source.game-agent.patch.yml'), '--port', '0',
    ]
const child = spawn(process.execPath, args, {
  cwd: home,
  env: {
    ...process.env,
    GAME_AGENT_HOME: home,
    MODEL_NAME: 'attach-fixture-model',
    MODEL_BASE_URL: server.baseURL,
    MODEL_API_KEY: API_KEY,
    GAME_AGENT_TELEMETRY_DISABLED: '1',
    ...extraEnv,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let out = ''
let err = ''
child.stdout.setEncoding('utf8').on('data', (chunk: string) => { out += chunk })
child.stderr.setEncoding('utf8').on('data', (chunk: string) => { err += chunk })

async function shutdown(code: number): Promise<never> {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = new Promise(resolve => child.once('exit', resolve))
    child.kill('SIGKILL')
    await exited
  }
  await server.close()
  await rm(home, { recursive: true, force: true })
  process.exit(code)
}

const url = await new Promise<URL>((resolve, reject) => {
  const timer = setTimeout(() => { reject(new Error(`host printed no access URL\n${out}\n${err}`)) }, READY_TIMEOUT_MS)
  const check = (): void => {
    const match = /^[^\n]*: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)$/m.exec(out)
    if (match === null || !out.includes('access URL saved to')) return
    clearTimeout(timer)
    child.stdout.off('data', check)
    resolve(new URL(match[1]!))
  }
  child.stdout.on('data', check)
  child.once('exit', (code) => { reject(new Error(`host exited (${String(code)}) before printing its access URL\n${out}\n${err}`)) })
}).catch(async (error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  return shutdown(1)
})

process.stdout.write(`${JSON.stringify({ origin: url.origin, tokenUrl: url.href, home })}\n`)
const lines = createInterface({ input: process.stdin })
lines.on('line', (line) => {
  if (line.trim() === 'requests') process.stdout.write(`${JSON.stringify({ requests: server.requests.length })}\n`)
})
lines.once('close', () => { void shutdown(0) })
