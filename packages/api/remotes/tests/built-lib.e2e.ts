import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const packageDir = resolve(fileURLToPath(new URL('..', import.meta.url)))
const root = resolve(packageDir, '../../..')

interface BuiltArtifact {
  readonly id: string
  readonly path: string
  readonly url: string
}

function builtExport(directory: string, entry = '.'): BuiltArtifact {
  const packagePath = join(root, 'packages', directory)
  const manifest = JSON.parse(readFileSync(join(packagePath, 'package.json'), 'utf8')) as {
    name: string
    exports: Record<string, string | { default?: string }>
  }
  const exported = manifest.exports[entry]
  const target = typeof exported === 'string' ? exported : exported?.default
  if (target === undefined || !target.startsWith('./lib/') || !target.endsWith('.js')) {
    throw new Error(`${manifest.name}: ${entry} must export a compiled JavaScript default`)
  }
  const path = resolve(packagePath, target)
  return { id: manifest.name, path, url: pathToFileURL(path).href }
}

const artifacts = {
  kernel: builtExport('kernel/kernel'),
  agent: builtExport('core/agent'),
  brand: builtExport('util/brand'),
  connectionHost: builtExport('client/connection'),
  connectionClient: builtExport('client/connection', './client'),
  tokenProvider: builtExport('host/authentication-token'),
  gatewayHost: builtExport('api/remote-gateway'),
  gatewayClient: builtExport('api/remote-gateway', './client'),
  remoteAccess: builtExport('api/remote-access'),
  goal: builtExport('goal/goal'),
  goalTypert: builtExport('goal/goal', './typert'),
  goalRemote: builtExport('goal/goal', './remote'),
  registryHost: builtExport('typert/registry'),
  registryClient: builtExport('typert/registry', './client'),
  protocol: builtExport('typert/protocol'),
  remoteInfo: builtExport('typert/protocol', './remote-info'),
  remotesHost: builtExport('api/remotes'),
  remotesClient: builtExport('api/remotes', './client'),
  session: builtExport('core/session'),
  sessionProjections: builtExport('session/session-projection'),
}
const browserBundles = [artifacts.registryClient, artifacts.connectionClient, artifacts.gatewayClient, artifacts.remotesClient]

type FailurePhase = 'after-host' | 'after-client'

function builtProbe(failurePhase?: FailurePhase): string {
  return `
    import assert from 'node:assert/strict'
    import { once } from 'node:events'
    import { createServer } from 'node:http'
    import { createRequire } from 'node:module'
    import * as zod from 'zod'

    const urls = ${JSON.stringify(Object.fromEntries(Object.entries(artifacts).map(([key, artifact]) => [key, artifact.url])))}
    const bundles = ${JSON.stringify(browserBundles)}
    const failurePhase = ${JSON.stringify(failurePhase ?? null)}
    const kernel = await import(urls.kernel)
    const { Context } = kernel
    const { default: AgentRegistry } = await import(urls.agent)
    const { brandString } = await import(urls.brand)
    const connectionHost = await import(urls.connectionHost)
    const tokenProvider = await import(urls.tokenProvider)
    const { default: Gateway } = await import(urls.gatewayHost)
    const { default: RemoteAccess } = await import(urls.remoteAccess)
    const { default: Goal } = await import(urls.goal)
    const { TYPERT } = await import(urls.goalTypert)
    const { default: TypertRegistry } = await import(urls.registryHost)
    const { remoteErrorOf } = await import(urls.protocol)
    const remotesHost = await import(urls.remotesHost)
    const { default: SessionStore } = await import(urls.session)
    const { default: SessionProjectionRegistry } = await import(urls.sessionProjections)
    const { WebSocket } = createRequire(urls.gatewayHost)('ws')

    const routes = []
    const upgrades = []
    const sockets = new Set()
    const clientSockets = []
    const requestErrors = []
    const goalRequests = []
    const host = new Context()
    const client = new Context()
    const hostFibers = []
    const clientFibers = []
    const mountHost = async (plugin, config) => {
      const fiber = host.plugin(plugin, config)
      hostFibers.push(fiber)
      await fiber.await()
    }
    const webServer = {
      host: '127.0.0.1', protocol: 'http:', port: 0,
      register(route) {
        routes.push(route)
        return () => { routes.splice(routes.indexOf(route), 1) }
      },
      registerUpgrade(route) {
        upgrades.push(route)
        return () => { upgrades.splice(upgrades.indexOf(route), 1) }
      },
    }
    host.provide('webServer', webServer)
    const signingRecord = {
      kind: 'grant', payload: { version: 1, secret: Buffer.alloc(32, 1).toString('base64url') },
    }
    host.provide('credentials', {
      readRecord(key) {
        assert.equal(key, 'client-connection/browser-session')
        return Promise.resolve(signingRecord)
      },
      async modifyRecord(key, mutate) {
        assert.equal(key, 'client-connection/browser-session')
        assert.equal(await mutate(signingRecord), undefined)
        return signingRecord
      },
    })

    const server = createServer((request, response) => {
      void host.waterfall('webserver/request', request, response, async () => {
        const path = new URL(request.url, 'http://127.0.0.1').pathname
        if (path.startsWith('/api/goals/')) goalRequests.push(request.method + ' ' + path)
        const route = routes.find(route => route.kind === 'exact'
          ? path === route.path : path === route.path || path.startsWith(route.path + '/'))
        if (route === undefined) { response.writeHead(404); response.end(); return }
        let peer
        if (route.auth === 'required') {
          const admission = host.connection.admit(request)
          if ('rejection' in admission) { response.writeHead(admission.rejection); response.end(); return }
          peer = admission.peer
        }
        await route.handler(request, response, peer)
      }).catch(error => { requestErrors.push(error.message); response.destroy(error) })
    })
    server.on('connection', socket => {
      sockets.add(socket)
      socket.on('error', () => { socket.destroy() })
      socket.once('close', () => { sockets.delete(socket) })
    })
    server.on('upgrade', (request, socket, head) => {
      void (async () => {
        const route = upgrades.find(route => route.path === new URL(request.url, 'http://127.0.0.1').pathname)
        if (route === undefined) { socket.destroy(); return }
        const admission = host.connection.admit(request)
        if ('rejection' in admission) { socket.end('HTTP/1.1 ' + admission.rejection + ' Unauthorized\\r\\nConnection: close\\r\\n\\r\\n'); return }
        await host.waterfall('webserver/upgrade', request, socket, head, admission.peer,
          async () => { await route.handler(request, socket, head, admission.peer) })
      })().catch(error => { requestErrors.push(error.message); socket.destroy(error) })
    })

    const globalNames = ['document', 'window', 'location', '__GAME_AGENT_TRANSPORT__']
    const previousGlobals = new Map(globalNames.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
    const installGlobal = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
    const failAt = phase => { if (failurePhase === phase) throw new Error('fixture failure: ' + phase) }
    let output = {}
    let failure
    try {
      await mountHost(connectionHost)
      await mountHost(TypertRegistry)
      await mountHost(SessionStore)
      await mountHost(SessionProjectionRegistry)
      await mountHost(AgentRegistry)
      await mountHost(RemoteAccess)
      await mountHost(Gateway)
      await mountHost(Goal)
      await host.typert.register(TYPERT)
      await mountHost(remotesHost)
      await mountHost(tokenProvider, { cookieMaxAgeDays: 30 })
      const makeAgent = id => {
        const ctx = host.extend()
        const session = ctx.sessions.create(brandString(id))
        return { id: session.id, options: {}, session, ctx, status: 'idle' }
      }
      const rootAgent = makeAgent('built-root-agent')
      const scopedAgent = makeAgent('built-scoped-agent')
      await host.agents.register(rootAgent)
      await host.agents.register(scopedAgent)
      assert.equal(routes.filter(route => route.path === '/api').length, 1)
      assert.equal(upgrades.filter(route => route.path === '/api/remote.mux').length, 1)
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      assert.notEqual(address, null)
      assert.notEqual(typeof address, 'string')
      webServer.port = address.port
      const origin = 'http://127.0.0.1:' + address.port
      failAt('after-host')

      const unauthorized = await fetch(origin + '/api')
      const unauthorizedStatus = unauthorized.status
      await unauthorized.text()
      const entries = []
      host.emit('webserver/entry-url', origin + '/', entries)
      assert.equal(entries.length, 1)
      assert.equal(new URL(entries[0].url).origin, origin)
      const login = await fetch(entries[0].url, { redirect: 'manual' })
      assert.equal(login.status, 303)
      assert.equal(login.headers.get('location'), './')
      const setCookie = login.headers.get('set-cookie')
      assert.notEqual(setCookie, null)
      const cookie = setCookie.split(';', 1)[0]
      await login.text()
      installGlobal('document', { baseURI: origin + '/' })
      installGlobal('location', { hostname: '127.0.0.1', origin, search: '' })
      installGlobal('__GAME_AGENT_TRANSPORT__', {
        fetch(input, init) {
          const url = new URL(input, origin + '/')
          assert.equal(url.origin, origin)
          const headers = new Headers(init.headers)
          headers.set('cookie', cookie)
          return fetch(url, { ...init, headers })
        },
        createWebSocket(url) {
          assert.equal(new URL(url).host, new URL(origin).host)
          const socket = new WebSocket(url, { headers: { cookie } })
          clientSockets.push(socket)
          return socket
        },
      })
      const handoffs = new Map()
      const currentModuleLoader = {
        load(handoff) {
          assert.equal(handoffs.has(handoff.id), false, 'duplicate Client bundle handoff')
          handoffs.set(handoff.id, handoff)
        },
      }
      installGlobal('window', { get __ModuleLoader__() { return currentModuleLoader } })
      for (const bundle of bundles) await import(bundle.url)
      assert.deepEqual([...handoffs.keys()], bundles.map(bundle => bundle.id))
      const externals = new Set()
      const instantiate = id => {
        const handoff = handoffs.get(id)
        assert.notEqual(handoff, undefined, 'missing Client bundle handoff ' + id)
        return handoff.factory(specifier => {
          externals.add(specifier)
          if (specifier === '@game-agent/kernel') return kernel
          if (specifier === 'zod') return zod
          throw new Error('unexpected Client external ' + specifier)
        })
      }
      let remotesFiber
      for (const bundle of bundles) {
        const plugin = instantiate(bundle.id)
        const config = bundle.id === ${JSON.stringify(artifacts.connectionClient.id)} ? { recovery: { get: () => undefined } } : undefined
        const fiber = client.plugin({ name: bundle.id, inject: plugin.inject, apply: plugin.apply }, config)
        clientFibers.push(fiber)
        await fiber.await()
        if (bundle.id === ${JSON.stringify(artifacts.remotesClient.id)}) remotesFiber = fiber
      }
      const readiness = AbortSignal.timeout(10_000)
      await new Promise((resolveReady, rejectReady) => {
        const finish = () => {
          if (client.connection.generation.getSnapshot() === undefined) return
          stop()
          readiness.removeEventListener('abort', abort)
          resolveReady()
        }
        const abort = () => { stop(); rejectReady(readiness.reason) }
        const stop = client.connection.generation.subscribe(finish)
        readiness.addEventListener('abort', abort, { once: true })
        finish()
      })
      failAt('after-client')
      client.typert.contexts.registerClient('agent', {
        identity: candidate => 'builtAgentId' in candidate ? candidate.builtAgentId : undefined,
      })
      const invalidResult = await client.remote.goals.create(rootAgent.id, { objective: 1 })
      assert.equal(invalidResult.ok, false)
      assert.equal(rootAgent.session.seq, 0)
      assert.equal(scopedAgent.session.seq, 0)
      const rootResult = await client.remote.goals.create(rootAgent.id, { objective: 'root goal' })
      assert.equal(rootResult.ok, true, JSON.stringify(rootResult))
      const rootEdit = await client.remote.goals.edit(rootAgent.id, rootResult.value.ref, { objective: 'edited root goal' })
      assert.equal(rootEdit.ok, true, JSON.stringify(rootEdit))
      assert.equal(host.goals.get(scopedAgent), undefined)
      const agentContext = client.extend({ builtAgentId: scopedAgent.id })
      const scopedResult = await agentContext.remote.goals.create({ objective: 'scoped goal', maxGoalRounds: 3 })
      assert.equal(scopedResult.ok, true, JSON.stringify(scopedResult))
      const createAfterDispose = client.remote.goals.create
      await remotesFiber.dispose()
      assert.equal(client.get('remote.goals'), undefined)
      assert.equal(client.typert.remotes.list().length, 0)
      const withdrawn = await createAfterDispose(rootAgent.id, { objective: 'must not reach HTTP' })
      assert.equal(withdrawn.ok, false)
      output = {
        unauthorizedStatus,
        invalidResult: {
          ok: invalidResult.ok,
          error: {
            name: invalidResult.error.name, code: invalidResult.error.code,
            message: invalidResult.error.message, details: invalidResult.error.details,
          },
          isError: invalidResult.error instanceof Error,
          marked: remoteErrorOf(invalidResult.error) === invalidResult.error,
        },
        rootResult: rootResult.value, rootEdit: rootEdit.value, scopedResult: scopedResult.value,
        rootGoal: host.goals.get(rootAgent), scopedGoal: host.goals.get(scopedAgent),
        rootEvents: rootAgent.session.seq, scopedEvents: scopedAgent.session.seq,
        handoffs: [...handoffs.keys()], externals: [...externals].sort(), goalRequests,
        withdrawn: { ok: withdrawn.ok, error: { code: withdrawn.error.code, message: withdrawn.error.message } },
        namespacesDisposed: client.get('remote.goals') === undefined,
      }
    } catch (error) {
      failure = error
    } finally {
      try {
        await client.fiber.dispose()
      } finally {
        try {
          await host.fiber.dispose()
        } finally {
          try {
            const socketClosures = [...sockets].map(socket => once(socket, 'close'))
            const serverClosed = server.listening ? new Promise((resolveClose, rejectClose) => server.close(error => {
              if (error === undefined) resolveClose()
              else rejectClose(error)
            })) : Promise.resolve()
            for (const socket of sockets) socket.destroy()
            server.closeAllConnections()
            await Promise.all([...socketClosures, serverClosed])
          } finally {
            for (const [name, descriptor] of previousGlobals) {
              if (descriptor === undefined) delete globalThis[name]
              else Object.defineProperty(globalThis, name, descriptor)
            }
          }
        }
      }
    }
    if (failure !== undefined) {
      if (failurePhase === null || failure.message !== 'fixture failure: ' + failurePhase) throw failure
      output.failure = failure.message
    }
    output.cleanup = {
      clientDisposed: clientFibers.every(fiber => fiber.uid === null) && client.get('remote') === undefined,
      hostDisposed: hostFibers.every(fiber => fiber.uid === null) && host.get('connection') === undefined && host.get('goals') === undefined,
      routes: routes.length, upgrades: upgrades.length, sockets: sockets.size,
      clientSocketsClosed: clientSockets.every(socket => socket.readyState === WebSocket.CLOSED),
      serverListening: server.listening, requestErrors,
    }
    output.runtime = {
      cwd: process.cwd(), nodeOptions: process.env.NODE_OPTIONS,
      flags: process.execArgv.slice(0, process.execArgv.indexOf('-e')),
    }
    process.stdout.write(JSON.stringify(output) + '\\n')
  `
}

interface ProbeOutput {
  readonly rootResult: { readonly ref: { readonly id: string; readonly revision: number } }
  readonly scopedResult: { readonly ref: { readonly id: string; readonly revision: number } }
  readonly invalidResult: { readonly error: { readonly message: string } }
  readonly withdrawn: { readonly error: { readonly message: string } }
  readonly cleanup: object
  readonly runtime: object
  readonly failure?: string
}

const cleanup = {
  clientDisposed: true, hostDisposed: true, routes: 0, upgrades: 0, sockets: 0,
  clientSocketsClosed: true, serverListening: false, requestErrors: [],
}

async function runBuiltProbe(failurePhase?: FailurePhase): Promise<ProbeOutput> {
  const missing = Object.values(artifacts).filter(artifact => !existsSync(artifact.path))
  if (missing.length > 0) {
    throw new Error(`Missing compiled Remote artifacts:\n${missing.map(artifact => artifact.path).join('\n')}\nRun pnpm build at the repository root before this artifact suite.`)
  }
  const result = await runPlainNode(builtProbe(failurePhase))
  const diagnostic = `Plain Node Remote artifact probe failed; missing transitive lib artifacts require pnpm build.\nstderr:\n${result.stderr}\nstdout:\n${result.stdout}`
  expect(result.killed, diagnostic).toBe(false)
  expect(result.signal, diagnostic).toBeNull()
  expect(result.exitCode, diagnostic).toBe(0)
  const output = JSON.parse(result.stdout.trim().split('\n').at(-1) ?? '') as ProbeOutput
  expect(output.cleanup).toEqual(cleanup)
  expect(output.runtime).toEqual({ cwd: packageDir, nodeOptions: '', flags: ['--input-type=module'] })
  return output
}

describe('Goal Remote built LIB chain', () => {
  it('root/Agent generated Remote over authenticated HTTP', { timeout: 60_000, retry: 0 }, async () => {
    const output = await runBuiltProbe()
    expect(output).toMatchObject({
      unauthorizedStatus: 401,
      invalidResult: {
        ok: false, isError: true, marked: true,
        error: { name: 'RemoteError', code: 'gateway/input-invalid', details: { endpoint: 'goals/create', field: 'request' } },
      },
      rootResult: { ref: { revision: 1 } },
      rootEdit: { objective: 'edited root goal', revision: 2 },
      scopedResult: { ref: { revision: 1 } },
      rootGoal: { objective: 'edited root goal', revision: 2, maxGoalRounds: 256 },
      scopedGoal: { objective: 'scoped goal', revision: 1, maxGoalRounds: 3 },
      rootEvents: 2, scopedEvents: 1,
      handoffs: browserBundles.map(bundle => bundle.id),
      externals: ['@game-agent/kernel', 'zod'],
      goalRequests: ['POST /api/goals/create', 'POST /api/goals/create', 'POST /api/goals/edit', 'POST /api/goals/create'],
      withdrawn: { ok: false, error: { code: 'gateway/internal' } },
      namespacesDisposed: true,
    })
    expect(output.rootResult.ref.id).toMatch(/^goal-/)
    expect(output.scopedResult.ref.id).toMatch(/^goal-/)
    expect(output.scopedResult.ref.id).not.toBe(output.rootResult.ref.id)
    expect(output.invalidResult.error.message).toContain('wire field "request" failed boundary validation')
    expect(output.withdrawn.error.message).toContain('no longer mounted')
  })

  it.each(['after-host', 'after-client'] as const)('Host/Client/HTTP teardown: %s', { timeout: 60_000, retry: 0 }, async (phase) => {
    expect((await runBuiltProbe(phase)).failure).toBe(`fixture failure: ${phase}`)
  })
})

function runPlainNode(script: string): Promise<{
  readonly exitCode: number | null
  readonly killed: boolean
  readonly signal: string | null
  readonly stdout: string
  readonly stderr: string
}> {
  return new Promise(resolveRun => {
    execFile(process.execPath, ['--input-type=module', '-e', script], {
      cwd: packageDir,
      env: { ...process.env, NODE_OPTIONS: '' },
      encoding: 'utf8',
      timeout: 55_000,
    }, (error, stdout, stderr) => {
      resolveRun({
        exitCode: error === null ? 0 : typeof error.code === 'number' ? error.code : null,
        killed: error?.killed === true,
        signal: error?.signal ?? null,
        stdout,
        stderr,
      })
    })
  })
}
