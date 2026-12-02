/** The web runtime plugin: front-end ownership, the advertised address, shell context, and the browser handoff. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { Context } from '@game-agent/kernel'
import { createLaunchEnvironmentSnapshot, GAME_AGENT_LAUNCH_ENVIRONMENT_KEY } from '@game-agent/launch-environment'
import type { WebServer } from '@game-agent/host-webserver'
import { apply, Config, internals } from '../src/index.ts'

const originalResolve = internals.resolveDistIndex
const originalOpen = internals.openBrowser
const dirs: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  internals.resolveDistIndex = originalResolve
  internals.openBrowser = originalOpen
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** A built front end owned by this test, so no Vite build is needed. */
function stageDist(): void {
  const dir = mkdtempSync(join(tmpdir(), 'game-agent-web-app-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'dist'))
  const index = join(dir, 'dist', 'index.html')
  writeFileSync(index, '<head></head><body>shell</body>')
  internals.resolveDistIndex = () => index
}

/** Web carrier without a network listener. */
function fakeWebServer(origin = 'http://127.0.0.1:4567'): WebServer {
  const server: Pick<WebServer, 'getOrigin' | 'registerFallback' | 'renderIndex'> = {
    getOrigin: () => origin,
    registerFallback: () => () => {},
    renderIndex: (html: string) => html,
  }
  return server as WebServer
}

interface ShellContribution {
  name: string
  variables: Record<string, { description: string }>
  resolve: () => Record<string, string>
}

function context(environment: Record<string, string> = {}): Context {
  stageDist()
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  ctx.provide('webServer', fakeWebServer())
  ctx.provide(GAME_AGENT_LAUNCH_ENVIRONMENT_KEY, createLaunchEnvironmentSnapshot([{ source: 'process', values: environment }]))
  return ctx
}

function shellContributions(ctx: Context): ShellContribution[] {
  const contributions: ShellContribution[] = []
  ctx.provide('shellEnv', {
    register(contribution: ShellContribution) {
      contributions.push(contribution)
      return () => { contributions.splice(contributions.indexOf(contribution), 1) }
    },
  } as never)
  return contributions
}

/** Contribute one openable entry, as the authentication row does in the real profile. */
function contributeEntry(ctx: Context): void {
  ctx.on('webserver/entry-url', (baseUrl, entries) => {
    entries.push({ label: 'game-agent web', url: `${baseUrl}?token=fixture`, open: true })
  })
}

describe('web-app runtime', () => {
  it('advertises the listener origin and publishes it to shell context', async () => {
    const ctx = context()
    const contributions = shellContributions(ctx)
    apply(ctx, new Config({ openBrowser: false, surfaceContext: true }))
    expect(ctx.webApp.getAdvertisedUrl()).toBe('http://127.0.0.1:4567/')
    await vi.waitFor(() => {
      expect(contributions.find(item => item.name === 'web-runtime')?.resolve()).toEqual({ GAME_AGENT_WEB_URL: 'http://127.0.0.1:4567/' })
    })
  })

  it('advertises the configured public root behind a prefix-stripping proxy', () => {
    const ctx = context()
    apply(ctx, new Config({ openBrowser: false, surfaceContext: false, publicUrl: 'https://proxy.example:8443/web' }))
    expect(ctx.webApp.getAdvertisedUrl()).toBe('https://proxy.example:8443/web/')
  })

  it('uses the listener origin when publicUrl is explicitly null', () => {
    const ctx = context()
    apply(ctx, new Config({ openBrowser: false, surfaceContext: false, publicUrl: null as never }))
    expect(ctx.webApp.getAdvertisedUrl()).toBe('http://127.0.0.1:4567/')
  })

  it('skips shell context registration when surface context is disabled', async () => {
    const ctx = context()
    const contributions = shellContributions(ctx)
    apply(ctx, new Config({ openBrowser: false, surfaceContext: false }))
    const available = Promise.withResolvers<undefined>()
    ctx.inject(['shellEnv'], () => { available.resolve(undefined) })
    await available.promise
    expect(contributions).toEqual([])
  })

  it('opens the first openable entry once, and only when asked to', async () => {
    const opened: string[] = []
    internals.openBrowser = async (url) => { opened.push(url) }
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const enabled = context()
    contributeEntry(enabled)
    apply(enabled, new Config({ openBrowser: true, surfaceContext: false }))
    const disabled = context()
    contributeEntry(disabled)
    apply(disabled, new Config({ openBrowser: false, surfaceContext: false }))
    await vi.waitFor(() => { expect(opened).toEqual(['http://127.0.0.1:4567/?token=fixture']) })
    expect(write).toHaveBeenCalledWith('game-agent web: opening the default browser; pass --no-open to disable\n')
  })

  it('does not open a browser on the remote end of an SSH session', () => {
    const open = vi.fn(async () => {})
    internals.openBrowser = open
    const ctx = context({ SSH_CONNECTION: '10.0.0.2 50000 10.0.0.1 22' })
    contributeEntry(ctx)
    apply(ctx, new Config({ openBrowser: true, surfaceContext: false }))
    expect(open).not.toHaveBeenCalled()
  })

  it('reports a failed handoff without the tokenized URL', async () => {
    internals.openBrowser = async (url) => { throw new Error(`no browser could open ${url}`) }
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const ctx = context()
    contributeEntry(ctx)
    apply(ctx, new Config({ openBrowser: true, surfaceContext: false }))
    await vi.waitFor(() => { expect(stderr).toHaveBeenCalled() })
    const message = String(stderr.mock.calls[0]?.[0])
    expect(message).toContain('could not open the default browser because no browser could open [access URL]')
    expect(message).not.toContain('token=fixture')
  })

  it('anchors the front-end index on the front-end package without requiring a build', () => {
    expect(originalResolve()).toMatch(/apps[/\\]web[/\\]dist[/\\]index\.html$/)
  })
})
