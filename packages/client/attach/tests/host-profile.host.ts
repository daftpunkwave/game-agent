/**
 * Responsibilities: Run a real `host` profile for Client process tests.
 * Contracts: Starts a scripted Messages server and a Host in a fresh home. Prints `{ type: 'ready', origin,
 *   tokenUrl, home }`, answers `requests` and `restart` commands on stdin, and emits one JSON response per
 *   command. The test-only overlay enables `ask_user_question` so attach can exercise forwarded question batches.
 * Constraints: Runs in its own process because Client tests cannot load Host packages; starts the built CLI when
 *   present and the source entry through tsx otherwise.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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
const toolPatch = join(home, 'attach-fixture.patch.yml')
await writeFile(toolPatch, [
  '- insert:',
  '    - id: attach-fixture-tool-ask-user',
  "      name: '@game-agent/tool-ask-user'",
  '',
].join('\n'), 'utf8')

const require = createRequire(import.meta.url)
const cliDir = dirname(require.resolve('@game-agent/cli/package.json'))
const built = join(cliDir, 'lib', 'main.js')
const sourcePatch = join(cliDir, 'src', 'sdk-source.game-agent.patch.yml')

interface ActiveHost {
  readonly child: ChildProcess
  readonly url: URL
}

async function startHost(port: number): Promise<ActiveHost> {
  const args = existsSync(built)
    ? [built, '--profile', 'host']
    : [
      '--conditions=@game-agent/source', '--import', import.meta.resolve('tsx/esm'), join(cliDir, 'src', 'main.ts'),
      '--profile', 'host', '--patch', sourcePatch,
    ]
  const child = spawn(process.execPath, [...args, '--patch', toolPatch, '--port', String(port)], {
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
  const output = { out: '', err: '' }
  child.stdout?.setEncoding('utf8').on('data', (chunk: string) => { output.out += chunk })
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => { output.err += chunk })
  const url = await new Promise<URL>((resolve, reject) => {
    const timer = setTimeout(() => { done(new Error(`host printed no access URL\n${output.out}\n${output.err}`)) }, READY_TIMEOUT_MS)
    const check = (): void => {
      const match = /^game-agent host: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)$/m.exec(output.out)
      if (match !== null && output.out.includes('game-agent host: access URL saved to')) done(undefined, new URL(match[1]!))
    }
    const exited = (code: number | null): void => {
      done(new Error(`host exited (${String(code)}) before printing its access URL\n${output.out}\n${output.err}`))
    }
    function done(error?: Error, value?: URL): void {
      clearTimeout(timer)
      child.stdout?.off('data', check)
      child.off('exit', exited)
      if (error === undefined) resolve(value!)
      else reject(error)
    }
    child.stdout?.on('data', check)
    child.once('exit', exited)
    check()
  })
  return { child, url }
}

async function stopHost(host: ActiveHost): Promise<void> {
  if (host.child.exitCode !== null || host.child.signalCode !== null) return
  const exited = new Promise<void>(resolve => host.child.once('exit', () => { resolve() }))
  host.child.kill('SIGTERM')
  const timer = setTimeout(() => { host.child.kill('SIGKILL') }, 15_000)
  await exited
  clearTimeout(timer)
}

const initialHost = await startHost(0).catch(async (error: unknown): Promise<never> => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  await server.close()
  await rm(home, { recursive: true, force: true })
  process.exit(1)
})
let activeHost = initialHost

async function shutdown(code: number): Promise<never> {
  await stopHost(activeHost)
  await server.close()
  await rm(home, { recursive: true, force: true })
  process.exit(code)
}

const urlFacts = (type: 'ready' | 'restarted'): object => ({
  type,
  origin: activeHost.url.origin,
  tokenUrl: activeHost.url.href,
  home,
})

process.stdout.write(`${JSON.stringify(urlFacts('ready'))}\n`)
const lines = createInterface({ input: process.stdin })
let commandTail = Promise.resolve()
lines.on('line', line => {
  commandTail = commandTail.then(async () => {
    if (line.trim() === 'requests') {
      process.stdout.write(`${JSON.stringify({ type: 'requests', requests: server.requests.length })}\n`)
    } else if (line.trim() === 'restart') {
      const port = Number(activeHost.url.port)
      await stopHost(activeHost)
      activeHost = await startHost(port)
      process.stdout.write(`${JSON.stringify(urlFacts('restarted'))}\n`)
    }
  }).catch(error => {
    process.stdout.write(`${JSON.stringify({ type: 'error', message: error instanceof Error ? error.message : String(error) })}\n`)
  })
})
lines.once('close', () => { void commandTail.then(() => shutdown(0)) })
