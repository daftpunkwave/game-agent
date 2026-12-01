/**
 * The host runtime over a real Loader tree with the real webserver, token
 * provider, and gateway: the printed access URL, the owner-only access file
 * and its removal on unload, and the token exchange that remote clients use.
 */

import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@game-agent/kernel'
import Loader from '@game-agent/kernel-loader'
import Include from '@game-agent/kernel-include'
import * as Connection from '@game-agent/client-connection'
import * as Token from '@game-agent/host-authentication-token'
import LocalCredentials from '@game-agent/credentials-local'
import WebServer from '@game-agent/host-webserver'
import TypertRegistry from '@game-agent/typert-registry'
import TypertGateway from '@game-agent/api-remote-gateway'
import RemoteAccess from '@game-agent/api-remote-access'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as HostRuntime from '../src/index.ts'
import { accessFilePath } from '../src/index.ts'
import { internals } from '../src/runtime-internals.ts'

interface Booted {
  readonly ctx: Context
  readonly home: string
  readonly out: string[]
  readonly err: string[]
}

const roots: string[] = []
const contexts: Context[] = []

afterEach(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
  internals.stdout = process.stdout
  internals.stderr = process.stderr
})

/**
 * Boot the host runtime on loopback with the real authentication stack.
 * @param runtimeConfig - extra host-runtime config.
 * @returns the booted tree and its captured output.
 */
async function boot(runtimeConfig: Record<string, unknown> = {}): Promise<Booted> {
  const root = await mkdtemp(join(tmpdir(), 'game-agent-host-runtime-'))
  roots.push(root)
  const home = join(root, 'home')
  const out: string[] = []
  const err: string[] = []
  internals.stdout = { write: (chunk: string) => out.push(chunk) }
  internals.stderr = { write: (chunk: string) => err.push(chunk) }
  const rows = [
    { name: '@game-agent/credentials-local', config: { path: join(root, '.credentials.yaml'), watch: false } },
    { name: '@game-agent/host-webserver', config: { host: '127.0.0.1', port: 0 } },
    { name: '@game-agent/client-connection' },
    { name: '@game-agent/host-authentication-token' },
    { name: '@game-agent/typert-registry' },
    { name: '@game-agent/api-remote-access' },
    { name: '@game-agent/api-remote-gateway' },
    { name: '@game-agent/host-app', config: { accessFileHome: home, accessFileName: 'host', ...runtimeConfig } },
  ]
  const configPath = join(root, 'game-agent.yml')
  await writeFile(configPath, rows.map(row => `- ${JSON.stringify({ ...row, name: `kernel:${row.name}` })}`).join('\n') + '\n')
  const ctx = new Context()
  ctx.baseUrl = pathToFileURL(root).href + '/'
  contexts.push(ctx)
  await ctx.plugin(Loader)
  Object.assign(ctx.loader.builtins, {
    include: Include,
    '@game-agent/credentials-local': LocalCredentials,
    '@game-agent/host-webserver': WebServer,
    '@game-agent/client-connection': Connection,
    '@game-agent/host-authentication-token': Token,
    '@game-agent/typert-registry': TypertRegistry,
    '@game-agent/api-remote-access': RemoteAccess,
    '@game-agent/api-remote-gateway': TypertGateway,
    '@game-agent/host-app': HostRuntime,
  })
  await ctx.loader.create({ name: 'kernel:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  return { ctx, home, out, err }
}

/** The single printed access URL. */
function printedUrl(booted: Booted): URL {
  const lines = booted.out.join('').split('\n').filter(line => /^.+: https?:\/\/.+\?token=/.test(line))
  expect(lines).toHaveLength(1)
  return new URL(lines[0]!.slice(lines[0]!.indexOf(': ') + 2))
}

describe('host runtime', () => {
  it('prints the loopback access URL and writes it to an owner-only access file', async () => {
    const booted = await boot()
    await vi.waitFor(() => { expect(booted.out.join('')).toContain('access URL saved to') })
    const url = printedUrl(booted)
    expect(url.origin).toBe(`http://127.0.0.1:${String(booted.ctx.webServer.port)}`)
    expect(url.pathname).toBe('/')
    expect(url.searchParams.get('token')).toMatch(/^[A-Za-z0-9_-]{20,}$/)
    const file = accessFilePath(booted.home, 'host')
    expect((await readFile(file, 'utf8')).trim()).toBe(url.href)
    if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o600)
    expect(booted.err).toEqual([])
  })

  it('removes the access file when the runtime unloads', async () => {
    const booted = await boot()
    const file = accessFilePath(booted.home, 'host')
    await vi.waitFor(async () => { await stat(file) })
    await booted.ctx.fiber.dispose()
    await expect(stat(file)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects API calls without a cookie and admits them after the printed token is exchanged', async () => {
    const booted = await boot()
    await vi.waitFor(() => { expect(booted.out.join('')).toContain('access URL saved to') })
    const url = printedUrl(booted)
    const call = (cookie?: string): Promise<Response> => fetch(`${url.origin}/api/$events/result`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...cookie === undefined ? {} : { cookie } },
      body: JSON.stringify({ type: 'client-request', rpcId: 'probe', method: '$events/result', payload: { args: {} } }),
    })
    expect((await call()).status).toBe(401)
    const wrong = await fetch(`${url.origin}/connect?token=not-the-token&interactions=answer`, { redirect: 'manual' })
    expect(wrong.status).toBe(401)
    await wrong.text()
    const exchanged = await fetch(`${url.origin}/connect?token=${url.searchParams.get('token')!}&interactions=answer`, { redirect: 'manual' })
    expect(exchanged.status).toBe(302)
    const cookie = exchanged.headers.get('set-cookie')?.split(';', 1)[0]
    await exchanged.text()
    expect(cookie).toBeDefined()
    expect((await call(cookie)).status).toBe(200)
  })

  it('advertises --public-url instead of the bind address', async () => {
    const booted = await boot({ publicUrl: 'https://host.example/ui' })
    await vi.waitFor(() => { expect(booted.out.join('')).toContain('access URL saved to') })
    expect(printedUrl(booted).href).toMatch(/^https:\/\/host\.example\/ui\/\?token=/)
  })

  it('prints nothing and writes no file when both are turned off', async () => {
    const booted = await boot({ printUrl: false, accessFileHome: null })
    await booted.ctx.loader.await()
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(booted.out).toEqual([])
    await expect(stat(join(booted.home, 'attach'))).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
