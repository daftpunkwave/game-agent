/**
 * Responsibilities: Turn a host access URL into a connected Remote client.
 * Contracts: `parseAccessUrl` accepts the line a host prints (`http(s)://host:port/?token=...`) at the root path and
 *   rejects any other shape, including user info and path prefixes. Every request goes to the origin of that URL:
 *   `onHost` refuses a path that resolves elsewhere, so the token and the cookie never leave the host the person named.
 *   `connectToHost` exchanges the launch token at `/connect` for an API cookie, composes the client Connection
 *   with that cookie on every HTTP call and WebSocket, mounts the session namespace, and exchanges the token again
 *   before every reconnect attempt. A `/connect` answer of 401 means the host restarted or the token is wrong: the
 *   first exchange throws `AttachError` with exit code 3, and a later one stops the Connection in its `rejected`
 *   state. An unreachable host throws `AttachError` with exit code 3 on the first exchange and keeps the Connection
 *   retrying afterwards. `redactToken` replaces the token in any text before it is printed.
 * Constraints: Runs under Node.js (`fetch` and the `ws` WebSocket). The token lives only in memory and in the
 *   `/connect` request; the cookie is held in one variable read by both carriers.
 */
import { Context } from '@game-agent/kernel'
import { ConnectionRejectedError, installConnection, type ConnectionHandle } from '@game-agent/client-connection/client'
import TypertRegistry from '@game-agent/typert-registry'
import { apply, inject } from '@game-agent/api-remote-gateway/client'
import SESSION_REMOTE from '@game-agent/api-session-controller/remote'
import WebSocket from 'ws'
import { AttachError } from './errors.ts'

/** A parsed host access URL. */
export interface AccessUrl {
  /** `http(s)://host:port`, without a trailing slash. */
  readonly origin: string
  /** The launch token from the `token` query parameter. */
  readonly token: string
}

/** A connected client and the handles the attach session needs. */
export interface HostConnection {
  /** The client Context carrying `ctx.remote` with the session namespace mounted. */
  readonly ctx: Context
  /** The Connection service: recovery state and generations. */
  readonly connection: ConnectionHandle
  /** Close every socket and dispose the client. */
  close(): Promise<void>
}

/** Options for {@link connectToHost}. */
export interface ConnectOptions {
  /** `'answer'` receives forwarded approvals and questions; `'none'` only observes. */
  readonly interactions: 'answer' | 'none'
  /** Timeout of one `/connect` exchange in milliseconds. */
  readonly exchangeTimeoutMs?: number
  /** Retry timing of the Connection loop; tests shorten it. */
  readonly recovery?: { readonly backoffBaseMs?: number; readonly backoffFactor?: number; readonly backoffMaxMs?: number }
}

const DEFAULT_EXCHANGE_TIMEOUT_MS = 10_000

/**
 * Parse a host access URL.
 * @param text - the URL a host printed or wrote to its access file.
 * @returns the origin and launch token.
 * @throws {AttachError} with exit code 2 when the text is not a root-path HTTP(S) URL carrying a `token` parameter.
 */
export function parseAccessUrl(text: string): AccessUrl {
  let url: URL
  try {
    url = new URL(text.trim())
  } catch {
    throw new AttachError('the access URL is not a valid URL', 2)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new AttachError('the access URL must use http or https', 2)
  // A host prints `scheme://host:port/?token=...`; user info would be sent nowhere useful and only hides the target.
  if (url.username !== '' || url.password !== '') throw new AttachError('the access URL must not carry a user name or password', 2)
  if (url.pathname !== '/') throw new AttachError('the access URL must use the host root path; attach does not support path prefixes', 2)
  const token = url.searchParams.get('token')
  if (token === null || token === '') throw new AttachError('the access URL carries no token; copy the whole line the host printed', 2)
  return { origin: url.origin, token }
}

/**
 * Replace launch tokens in text before it is printed.
 * @param text - any diagnostic text.
 * @param token - the token to hide, when known.
 * @returns the text with every `token=` value and the known token replaced by `[token]`.
 */
export function redactToken(text: string, token?: string): string {
  let redacted = text.replace(/([?&]token=)[^&\s#]+/g, '$1[token]')
  if (token !== undefined && token !== '') redacted = redacted.split(token).join('[token]')
  return redacted
}

/**
 * Resolve a request path against the host and refuse anything that leaves it, so the cookie and the launch token are
 * only ever sent to the origin of the access URL the person gave.
 * @param input - a path or URL the Connection asks for.
 * @param origin - the host origin.
 * @returns the absolute URL on the host.
 * @throws {Error} when the resolved URL has another origin.
 */
export function onHost(input: string | URL, origin: string): URL {
  const url = new URL(input, `${origin}/`)
  if (url.origin !== origin) throw new Error(`refusing a request outside the host: ${url.origin}`)
  return url
}

/**
 * Exchange the launch token for an API cookie.
 * @param access - origin and token.
 * @param interactions - the forwarded-event participation the cookie admits.
 * @param timeoutMs - abort the request after this long.
 * @returns the cookie pair (`name=value`).
 * @throws {ConnectionRejectedError} when the host answers 401; any other failure is a plain error.
 */
async function exchangeToken(access: AccessUrl, interactions: 'answer' | 'none', timeoutMs: number): Promise<string> {
  const url = onHost('/connect', access.origin)
  url.searchParams.set('token', access.token)
  url.searchParams.set('interactions', interactions)
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
  await response.text()
  if (response.status === 401) throw new ConnectionRejectedError('the host rejected the token', { status: 401 })
  if (response.status !== 302) throw new Error(`the host answered HTTP ${String(response.status)} to the token exchange`)
  const cookie = response.headers.get('set-cookie')?.split(';', 1)[0] ?? ''
  if (cookie === '') throw new Error('the host answered the token exchange without a cookie')
  return cookie
}

/**
 * Connect to a running host.
 * @param access - origin and launch token.
 * @param options - forwarded-event participation and timing.
 * @returns the connected client.
 * @throws {AttachError} with exit code 3 when the first exchange fails (rejected token or unreachable host).
 */
export async function connectToHost(access: AccessUrl, options: ConnectOptions): Promise<HostConnection> {
  const timeoutMs = options.exchangeTimeoutMs ?? DEFAULT_EXCHANGE_TIMEOUT_MS
  let cookie: string
  try {
    cookie = await exchangeToken(access, options.interactions, timeoutMs)
  } catch (error) {
    if (error instanceof ConnectionRejectedError) {
      throw new AttachError('the host rejected the token; copy the URL the host printed at startup', 3)
    }
    const reason = error instanceof Error ? error.message : String(error)
    throw new AttachError(`cannot reach ${access.origin}: ${redactToken(reason, access.token)}`, 3)
  }
  const base = `${access.origin}/`
  const sockets = new Set<WebSocket>()
  const ctx = new Context()
  installConnection(ctx, {
    interactions: options.interactions,
    onDiagnostic: () => undefined,
    ...options.recovery === undefined ? {} : { recovery: options.recovery },
    transport: {
      streamBaseUrl: base,
      fetch: (input, init) => fetch(onHost(input, access.origin), {
        ...init,
        headers: { ...Object.fromEntries(new Headers(init.headers)), cookie },
      }),
      createWebSocket: (url) => {
        const socket = new WebSocket(url, { headers: { cookie } })
        sockets.add(socket)
        socket.once('close', () => { sockets.delete(socket) })
        return socket
      },
      // The host revokes the cookie when its socket closes, so every reconnect exchanges the token again.
      beforeConnect: async () => { cookie = await exchangeToken(access, options.interactions, timeoutMs) },
    },
  })
  await ctx.plugin(TypertRegistry)
  await ctx.plugin({ apply, inject })
  await ctx.remote.$mount(SESSION_REMOTE)
  // The single program types `ctx.connection` for both faces; this package is Client code.
  const connection = ctx.get('connection') as unknown as ConnectionHandle
  return {
    ctx,
    connection,
    async close(): Promise<void> {
      await ctx.fiber.dispose()
      for (const socket of sockets) socket.terminate()
    },
  }
}
