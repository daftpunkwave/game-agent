/**
 * Responsibilities: Compose and run the simulated game server: world, game clock, MCP binding, account data store, router, and a loopback HTTP listener that wakes the world when the next happening is due.
 * Contracts: `startSimulatedGameServer` resolves once the listener accepts connections and reports the actual port; `close()` stops the wake-up timer, the MCP binding, and the listener. Requests whose `Host` header is not a loopback name are refused (DNS rebinding protection); bodies larger than `maxBodyBytes` are refused with 413.
 * Constraints: Listens on loopback addresses only. Credentials are required at startup and must be at least `MIN_CREDENTIAL_LENGTH` characters. Time, randomness, and timers are injectable so tests drive the world deterministically.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { GameAgentError } from '@game-agent/error'
import { createMcpGameHandler, type ReservedToolNames } from '@game-agent/mcp-game-server'
import type { Clock, Rng } from '@game-agent/ports'
import { DEFAULT_ACCOUNTS, DEFAULT_GAME_RULES, GameClock, GameWorld, MemoryAccountDataStore, type AccountDataStore, type AccountProfile, type GameRules } from '@game-agent/simulated-game'
import { MIN_CREDENTIAL_LENGTH } from './credentials.ts'
import { SimulatedGameService } from './game-service.ts'
import { createRouter, errorResponse, HttpError } from './routes.ts'

/** Timer functions used to wake the world; production uses `setTimeout`/`clearTimeout`. */
export interface ServerTimers {
  set(callback: () => void, milliseconds: number): unknown
  clear(handle: unknown): void
}

/** Settings of one server. */
export interface SimulatedGameServerOptions {
  readonly serviceCredential: string
  /** Enables the clock control API. */
  readonly controlCredential?: string
  /** Loopback address to bind; `127.0.0.1` by default. */
  readonly host?: '127.0.0.1' | '::1' | 'localhost'
  /** 0 picks a free port. */
  readonly port?: number
  readonly baseClock: Clock
  readonly rng: Rng
  readonly rate?: number
  readonly rules?: GameRules
  readonly accounts?: readonly AccountProfile[]
  readonly accountData?: AccountDataStore
  readonly exposeHiddenView?: boolean
  readonly reservedTools?: ReservedToolNames
  readonly timers?: ServerTimers
  readonly maxBodyBytes?: number
  /** Reports request failures and errors absorbed by the MCP binding. */
  readonly onError?: (error: Error) => void
}

/** A running server. */
export interface SimulatedGameServer {
  readonly url: string
  readonly port: number
  readonly world: GameWorld
  readonly clock: GameClock
  readonly accountData: AccountDataStore
  /** MCP endpoint of one account. */
  accountUrl(accountId: string): string
  /** Process everything due now and reschedule the wake-up timer (for tests that move the base clock). */
  tick(): void
  close(): Promise<void>
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024
/** Longest single wait; timers beyond it are re-armed so very slow rates never overflow `setTimeout`. */
const MAX_WAKE_DELAY_MS = 60 * 60_000

const nodeTimers: ServerTimers = {
  set: (callback, milliseconds) => setTimeout(callback, milliseconds).unref(),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

function hostName(header: string | undefined): string | undefined {
  if (header === undefined) return undefined
  if (header.startsWith('[')) return header.slice(0, header.indexOf(']') + 1)
  return header.split(':', 1)[0]
}

async function toRequest(message: IncomingMessage, origin: string, maxBodyBytes: number): Promise<Request> {
  const headers = new Headers()
  for (const [name, value] of Object.entries(message.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item)
    else if (value !== undefined) headers.set(name, value)
  }
  const method = message.method ?? 'GET'
  if (method === 'GET' || method === 'HEAD') return new Request(new URL(message.url ?? '/', origin), { method, headers })
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of message) {
    size += (chunk as Buffer).length
    if (size > maxBodyBytes) throw new HttpError(413, 'PAYLOAD_TOO_LARGE', `the request body exceeds ${maxBodyBytes} bytes`)
    chunks.push(chunk as Buffer)
  }
  return new Request(new URL(message.url ?? '/', origin), { method, headers, body: Buffer.concat(chunks) })
}

async function writeResponse(response: Response, target: ServerResponse): Promise<void> {
  const headers: Record<string, string | string[]> = {}
  response.headers.forEach((value, name) => {
    const existing = headers[name]
    headers[name] = existing === undefined ? value : [...(Array.isArray(existing) ? existing : [existing]), value]
  })
  target.writeHead(response.status, headers)
  if (response.body === null) {
    target.end()
    return
  }
  for await (const chunk of response.body) target.write(chunk)
  target.end()
}

/**
 * Start a server.
 * @throws GameAgentError `SIM_SERVER_CONFIG` for missing or short credentials.
 */
export async function startSimulatedGameServer(options: SimulatedGameServerOptions): Promise<SimulatedGameServer> {
  for (const [name, value] of [['service', options.serviceCredential], ['control', options.controlCredential]] as const) {
    if (value !== undefined && value.length < MIN_CREDENTIAL_LENGTH) {
      throw new GameAgentError(`the ${name} credential must be at least ${MIN_CREDENTIAL_LENGTH} characters`, 'SIM_SERVER_CONFIG')
    }
  }
  const clock = new GameClock(options.baseClock, { rate: options.rate ?? 1 })
  const world = new GameWorld({ clock, rng: options.rng, rules: options.rules ?? DEFAULT_GAME_RULES, accounts: options.accounts ?? DEFAULT_ACCOUNTS })
  const accountData = options.accountData ?? new MemoryAccountDataStore(options.baseClock)
  const timers = options.timers ?? nodeTimers
  const reportError = (error: unknown) => options.onError?.(error instanceof Error ? error : new Error(String(error)))
  const mcp = createMcpGameHandler({
    service: new SimulatedGameService(world, { exposeHiddenView: options.exposeHiddenView ?? false }),
    serverName: 'game-agent-simulated-game',
    serverVersion: '1.0.0',
    ...(options.reservedTools === undefined ? {} : { reservedTools: options.reservedTools }),
    onError: reportError,
  })

  let wakeHandle: unknown
  let closed = false
  const tick = (): void => {
    if (closed) return
    world.advance()
    if (wakeHandle !== undefined) timers.clear(wakeHandle)
    wakeHandle = undefined
    const due = world.nextDueAt()
    const at = due === undefined ? undefined : clock.toBaseTime(due)
    if (at === undefined) return
    const delay = Math.min(MAX_WAKE_DELAY_MS, Math.max(0, at - options.baseClock.now()))
    wakeHandle = timers.set(tick, delay)
  }

  const route = createRouter({
    world,
    clock,
    mcp,
    accountData,
    serviceCredential: options.serviceCredential,
    ...(options.controlCredential === undefined ? {} : { controlCredential: options.controlCredential }),
    onClockChanged: tick,
  })
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES
  const host = options.host ?? '127.0.0.1'
  let origin = ''

  const http: Server = createServer((message, target) => {
    void (async () => {
      let response: Response
      try {
        const name = hostName(message.headers.host)
        if (name === undefined || !LOOPBACK_HOSTS.has(name)) throw new HttpError(421, 'HOST_NOT_ALLOWED', 'requests must address the server by a loopback host name')
        response = await route(await toRequest(message, origin, maxBodyBytes))
        if (response.status >= 500) reportError(new Error(`request failed with status ${response.status}`))
      } catch (error) {
        if (!(error instanceof HttpError)) reportError(error)
        response = errorResponse(error)
      }
      await writeResponse(response, target)
      // Keep the world's timer aligned with commands that scheduled new settlements.
      tick()
    })().catch((error: unknown) => {
      reportError(error)
      target.destroy()
    })
  })

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject)
    http.listen(options.port ?? 0, host, () => {
      http.off('error', reject)
      resolve()
    })
  })
  const { port } = http.address() as AddressInfo
  origin = `http://${host.includes(':') ? `[${host}]` : host}:${port}`
  tick()

  return {
    url: origin,
    port,
    world,
    clock,
    accountData,
    accountUrl: (accountId) => `${origin}/accounts/${encodeURIComponent(accountId)}/mcp`,
    tick,
    async close() {
      closed = true
      if (wakeHandle !== undefined) timers.clear(wakeHandle)
      await mcp.close()
      http.closeAllConnections()
      await new Promise<void>((resolve) => http.close(() => resolve()))
    },
  }
}
