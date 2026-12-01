/** A Node API client recovers from a dropped mux socket through a real token Host by exchanging its token again. */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { Context } from '@game-agent/kernel'
import {
  ConnectionRejectedError,
  installConnection,
  type ConnectionHandle,
  type ConnectionState,
} from '@game-agent/client-connection/client'
import TypertRegistry from '@game-agent/typert-registry'
import { afterEach, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { apply, inject } from '../src/client/index.ts'

interface Host {
  readonly process: ChildProcessWithoutNullStreams
  readonly origin: string
  readonly tokenUrl: URL
}

interface Client {
  readonly ctx: Context
  readonly connection: ConnectionHandle
  readonly states: ConnectionState[]
  readonly sockets: WebSocket[]
  readonly exchanges: number[]
}

const hosts: Host[] = []
const clients: Client[] = []
const FAST_RECOVERY = { backoffBaseMs: 20, backoffFactor: 2, backoffMaxMs: 100, generationReadyTimeoutMs: 5_000 }
const HOST_SCRIPT = fileURLToPath(new URL('./token-host.host.ts', import.meta.url))

afterEach(async () => {
  for (const client of clients.splice(0)) {
    await client.ctx.fiber.dispose()
    for (const socket of client.sockets) {
      if (socket.readyState !== WebSocket.CLOSED) {
        socket.terminate()
        await once(socket, 'close').catch(() => undefined)
      }
    }
  }
  for (const host of hosts.splice(0)) await stop(host)
  vi.restoreAllMocks()
})

describe('Node API client reconnect through a token Host', () => {
  it('exchanges the launch token again after a socket drop and returns to connected', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const host = await boot()
    const client = await connect(host, host.tokenUrl)
    await vi.waitFor(() => { expect(client.connection.state.getSnapshot()).toBe('connected') }, { timeout: 15_000 })
    expect(client.exchanges).toEqual([302])

    liveSocket(client).terminate()

    await vi.waitFor(() => { expect(client.states).toEqual(['connected', 'connecting', 'connected']) }, { timeout: 15_000 })
    // One exchange to start, one before the replacement attempt; the revoked credential is never retried.
    expect(client.exchanges).toEqual([302, 302])
    expect(client.sockets).toHaveLength(2)
  }, 60_000)

  it('stops in the rejected state when the Host refuses the launch token on reconnect', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const host = await boot()
    const tokenUrl = new URL(host.tokenUrl)
    const client = await connect(host, tokenUrl)
    await vi.waitFor(() => { expect(client.connection.state.getSnapshot()).toBe('connected') }, { timeout: 15_000 })

    // The Host restarted with a new launch token: the one the client holds no longer authenticates.
    tokenUrl.searchParams.set('token', 'stale-launch-token')
    liveSocket(client).terminate()

    await vi.waitFor(() => { expect(client.connection.state.getSnapshot()).toBe('rejected') }, { timeout: 15_000 })
    expect(client.states).toEqual(['connected', 'connecting', 'rejected'])
    expect(client.exchanges).toEqual([302, 401])
    await new Promise(resolve => setTimeout(resolve, 300))
    expect(client.exchanges).toEqual([302, 401])
    expect(client.sockets).toHaveLength(1)
  }, 60_000)

  it('keeps retrying, without a terminal state, while the Host is unreachable', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const host = await boot()
    const client = await connect(host, host.tokenUrl)
    await vi.waitFor(() => { expect(client.connection.state.getSnapshot()).toBe('connected') }, { timeout: 15_000 })

    hosts.splice(hosts.indexOf(host), 1)
    await stop(host)

    await vi.waitFor(() => { expect(client.exchanges.filter(status => status === 0).length).toBeGreaterThanOrEqual(2) }, { timeout: 15_000 })
    expect(client.connection.state.getSnapshot()).toBe('connecting')
    expect(client.states).not.toContain('rejected')
    expect(client.sockets).toHaveLength(1)
  }, 60_000)
})

/**
 * Spawn the token Host fixture and wait for the line carrying its origin and launch-token URL. The Host runs in its
 * own process because the Host and Client faces merge different services into the kernel `Context` under the same
 * keys, so a Client test cannot load the Host plugins.
 */
async function boot(): Promise<Host> {
  const child = spawn(process.execPath, ['--conditions=@game-agent/source', '--import', 'tsx/esm', HOST_SCRIPT], {
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
  const exited = once(child, 'exit').then(([code]): never => {
    throw new Error(`token host exited with code ${String(code)} before it was ready:\n${stderr}`)
  })
  const ready = (async () => {
    for await (const line of createInterface({ input: child.stdout })) return JSON.parse(line) as { origin: string; tokenUrl: string }
    throw new Error(`token host closed standard output before it was ready:\n${stderr}`)
  })()
  const facts = await Promise.race([ready, exited])
  exited.catch(() => undefined)
  const host = { process: child, origin: facts.origin, tokenUrl: new URL(facts.tokenUrl) }
  hosts.push(host)
  return host
}

/** End the Host's standard input, which unloads it, and wait for the process to exit. */
async function stop(host: Host): Promise<void> {
  if (host.process.exitCode !== null || host.process.signalCode !== null) return
  const exited = once(host.process, 'exit')
  host.process.stdin.end()
  const timer = setTimeout(() => { host.process.kill('SIGKILL') }, 10_000)
  await exited
  clearTimeout(timer)
}

/**
 * Compose a Node client the way an attaching command does: exchange the launch token at `/connect`, keep the cookie
 * in one variable read by both carriers, and exchange again in `beforeConnect`. `exchanges` records each outcome:
 * the HTTP status, or 0 when the Host could not be reached.
 */
async function connect(host: Host, tokenUrl: URL): Promise<Client> {
  const exchanges: number[] = []
  let cookie = ''
  const exchange = async (signal?: AbortSignal): Promise<void> => {
    let response: Response
    try {
      response = await fetch(tokenUrl, { redirect: 'manual', ...signal === undefined ? {} : { signal } })
    } catch (error) {
      exchanges.push(0)
      throw error
    }
    exchanges.push(response.status)
    await response.text()
    if (response.status === 401) throw new ConnectionRejectedError('the Host rejected the launch token', { status: 401 })
    if (response.status !== 302) throw new Error(`launch token exchange answered HTTP ${String(response.status)}`)
    cookie = response.headers.get('set-cookie')?.split(';', 1)[0] ?? ''
  }
  await exchange()
  const base = `${host.origin}/`
  const ctx = new Context()
  const sockets: WebSocket[] = []
  installConnection(ctx, {
    interactions: 'answer',
    recovery: FAST_RECOVERY,
    transport: {
      streamBaseUrl: base,
      fetch: (input, init) => fetch(new URL(input, base), {
        ...init,
        headers: { ...Object.fromEntries(new Headers(init.headers)), cookie },
      }),
      createWebSocket: (url) => {
        const socket = new WebSocket(url, { headers: { cookie } })
        sockets.push(socket)
        return socket
      },
      beforeConnect: exchange,
    },
  })
  const connection = ctx.get('connection') as ConnectionHandle
  const states: ConnectionState[] = []
  connection.state.subscribe(() => {
    const state = connection.state.getSnapshot()
    if (state !== undefined) states.push(state)
  })
  await ctx.plugin(TypertRegistry)
  await ctx.plugin({ apply, inject })
  const client = { ctx, connection, states, sockets, exchanges }
  clients.push(client)
  return client
}

function liveSocket(client: Client): WebSocket {
  const socket = client.sockets.find(candidate => candidate.readyState === WebSocket.OPEN)
  if (socket === undefined) throw new Error('fixture: no open mux socket')
  return socket
}
