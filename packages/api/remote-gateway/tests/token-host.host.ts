/**
 * Responsibilities: Run a real token-authenticated Host in its own process for Client-face tests: the Loader composes
 * the web server, connection, token authentication, Typert registry, Remote access, the gateway, and the operator
 * fixture on a loopback port.
 * Contracts: Started with `node --conditions=@game-agent/source --import tsx/esm token-host.host.ts`. Prints one JSON
 * line `{"origin","tokenUrl"}` on standard output once the Loader settles, where `tokenUrl` is the `/connect` URL with
 * the launch token and `interactions=answer`. Unloads the Host and exits when standard input ends or on SIGTERM.
 * Constraints: The Host face and the Client face merge different services into the kernel `Context` under the same
 * keys, so a Client test never imports this module; it spawns it. Loopback only; the working directory is a
 * temporary directory removed on exit.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@game-agent/kernel'
import Loader from '@game-agent/kernel-loader'
import Include from '@game-agent/kernel-include'
import * as Connection from '@game-agent/client-connection'
import * as Token from '@game-agent/host-authentication-token'
import { BrowserAuth } from '@game-agent/host-authentication-token/src/browser-auth.ts'
import LocalCredentials from '@game-agent/credentials-local'
import WebServer from '@game-agent/host-webserver'
import * as FrontendStatic from '@game-agent/host-frontend-static'
import TypertRegistry from '@game-agent/typert-registry'
import TypertGateway from '@game-agent/api-remote-gateway'
import RemoteAccess from '@game-agent/api-remote-access'
import OperatorConnectFixture from './operator-connect-fixture.ts'

const root = await mkdtemp(join(tmpdir(), 'game-agent-token-host-'))
const distIndex = join(root, 'index.html')
await writeFile(distIndex, '<head></head><body>token host fixture</body>')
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

let stopping: Promise<void> | undefined
const stop = (): Promise<void> => {
  stopping ??= (async () => {
    ctx.get('operatorConnectFixture')?.streamCleanup.resolve(undefined)
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
    process.exit(0)
  })()
  return stopping
}
process.stdin.on('end', () => { void stop() })
process.stdin.resume()
process.on('SIGTERM', () => { void stop() })
process.stdout.write(`${JSON.stringify({ origin, tokenUrl: tokenUrl.href })}\n`)
