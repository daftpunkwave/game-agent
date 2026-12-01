/** A Node API client recovers from a dropped mux socket through a real token Host by exchanging its token again. */
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@game-agent/kernel'
import Loader from '@game-agent/kernel-loader'
import Include from '@game-agent/kernel-include'
import * as Connection from '@game-agent/client-connection'
import {
  ConnectionRejectedError,
  installConnection,
  type ConnectionHandle,
  type ConnectionState,
} from '@game-agent/client-connection/client'
import * as Token from '@game-agent/host-authentication-token'
import { BrowserAuth } from '@game-agent/host-authentication-token/src/browser-auth.ts'
import LocalCredentials from '@game-agent/credentials-local'
import WebServer from '@game-agent/host-webserver'
import * as FrontendStatic from '@game-agent/host-frontend-static'
import TypertRegistry from '@game-agent/typert-registry'
import TypertGateway from '@game-agent/api-remote-gateway'
import RemoteAccess from '@game-agent/api-remote-access'
import { afterEach, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { apply, inject } from '../src/client/index.ts'
import OperatorConnectFixture from './operator-connect-fixture.ts'

interface Host {
  readonly ctx: Context
  readonly origin: string
  readonly root: string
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
  for (const host of hosts.splice(0)) {
    host.ctx.get('operatorConnectFixture')?.streamCleanup.resolve(undefined)
    await host.ctx.fiber.dispose()
    await rm(host.root, { recursive: true, force: true })
  }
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

    await stop(host)

    await vi.waitFor(() => { expect(client.exchanges.filter(status => status === 0).length).toBeGreaterThanOrEqual(2) }, { timeout: 15_000 })
    expect(client.connection.state.getSnapshot()).toBe('connecting')
    expect(client.states).not.toContain('rejected')
    expect(client.sockets).toHaveLength(1)
  }, 60_000)
})

async function boot(): Promise<Host> {
  const root = await mkdtemp(join(tmpdir(), 'game-agent-node-reconnect-'))
  const distIndex = join(root, 'index.html')
  await writeFile(distIndex, '<head></head><body>node reconnect fixture</body>')
  const configPath = join(root, 'game-agent.yml')
  const rows = [
    { name: '@game-agent/credentials-local', config: { path: join(root, '.credentials.yaml'), watch: false } },
    { name: '@game-agent/host-webserver', config: { host: '127.0.0.1', port: 0 } },
    { name: '@game-agent/client-connection' },
    { name: '@game-agent/host-authentication-token' },
    { name: '@game-agent/host-frontend-static', config: { distIndex } },
    { name: '@game-agent/typert-registry' },
    { name: '@game-agent/api-remote-access' },
    { name: '@game-agent/api-remote-gateway' },
    { name: '@fixture/operator-connect' },
  ]
  await writeFile(configPath, rows.map(row => `- ${JSON.stringify({ ...row, name: `kernel:${row.name}` })}`).join('\n') + '\n')
  const ctx = new Context()
  ctx.baseUrl = pathToFileURL(root).href + '/'
  await ctx.plugin(Loader)
  Object.assign(ctx.loader.builtins, {
    include: Include,
    '@game-agent/credentials-local': LocalCredentials,
    '@game-agent/host-webserver': WebServer,
    '@game-agent/client-connection': Connection,
    '@game-agent/host-authentication-token': Token,
    '@game-agent/host-frontend-static': FrontendStatic,
    '@game-agent/typert-registry': TypertRegistry,
    '@game-agent/api-remote-access': RemoteAccess,
    '@game-agent/api-remote-gateway': TypertGateway,
    '@fixture/operator-connect': OperatorConnectFixture,
  })
  await ctx.loader.create({ name: 'kernel:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  const origin = `http://127.0.0.1:${String(ctx.webServer.port)}`
  const auth = await BrowserAuth.create(ctx[Context.root], ctx.credentials, 30)
  const tokenUrl = new URL(auth.authenticatedUrl(`${origin}/connect`))
  tokenUrl.searchParams.set('interactions', 'answer')
  const host = { ctx, origin, root, tokenUrl }
  hosts.push(host)
  return host
}

async function stop(host: Host): Promise<void> {
  hosts.splice(hosts.indexOf(host), 1)
  host.ctx.operatorConnectFixture.streamCleanup.resolve(undefined)
  await host.ctx.fiber.dispose()
  await rm(host.root, { recursive: true, force: true })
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
  // `ctx.connection` is typed by the Host face in this shared program; the Client installs the Client handle.
  const connection = ctx.get('connection') as unknown as ConnectionHandle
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
