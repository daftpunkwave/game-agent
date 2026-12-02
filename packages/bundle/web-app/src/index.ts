/**
 * @game-agent/web-app — the browser bundle's runtime plugin plus the bundle
 * patch (`game-agent.patch.yml`, declared by the `gameAgent.bundle.patch`
 * manifest field). The web profile layers this bundle over
 * `@game-agent/host-app`, which owns the listener, launch-token
 * authentication, the printed access URL, and the access file. This plugin
 * adds what only a browser needs: it serves the built front end through the
 * `frontend-static` fallback owner, provides the `webApp` service and the
 * `GAME_AGENT_WEB_URL` shell variable, and hands the access URL to the default
 * browser once the host has published it.
 * @module @game-agent/web-app
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@game-agent/kernel'
import z from '@game-agent/schema'
import { auditStartupEntries } from '@game-agent/app-boot'
import type {} from '@game-agent/client-connection'
import * as FrontendStatic from '@game-agent/host-frontend-static'
import type { WebEntryUrl } from '@game-agent/host-webserver'
import { parsePublicUrl } from '@game-agent/host-app/public-url'
import { launchedThroughSsh, launchEnvironmentOf } from '@game-agent/launch-environment'
import { scrubbedParentEnv } from '@game-agent/subprocess'
import type {} from '@game-agent/kernel-loader'
import type {} from '@game-agent/shell-env'

/** The browser UI this process serves, provided by the `web-runtime` row. */
export interface WebApp {
  /**
   * The URL this UI advertises, also used for `GAME_AGENT_WEB_URL`.
   * @returns the configured `publicUrl`, otherwise the listener origin.
   */
  getAdvertisedUrl(): string
}

declare module '@game-agent/kernel' {
  interface Context {
    /** The browser UI this process serves; absent when no web runtime is mounted. */
    webApp: WebApp
  }
}

/** Stable Kernel plugin name. */
export const name = 'web-app'

/** Services required before the web runtime can mount. */
export const inject = ['webServer']

/** Plugin config: composed deployment settings plus per-invocation command-line values. */
export interface Config {
  /** Open the access URL in the default browser after the Loader tree settles; an SSH launch suppresses it. */
  openBrowser: boolean
  /** Register the `GAME_AGENT_WEB_URL` shell variable naming this UI. */
  surfaceContext: boolean
  /**
   * Canonical HTTP(S) root to advertise in `GAME_AGENT_WEB_URL` and `webApp.getAdvertisedUrl()`, normalized to end
   * in `/`. Configures no routing or authentication. Absent or YAML `null` advertises the bind-address URL.
   */
  publicUrl?: string
}

export const Config: z<Config> = z.object({
  openBrowser: z.boolean().default(true),
  surfaceContext: z.boolean().default(true),
  publicUrl: z.transform(z.string(), value => parsePublicUrl(value).href),
})

/** Environment variable naming the advertised URL of this browser UI. */
const GAME_AGENT_WEB_URL = 'GAME_AGENT_WEB_URL' as const

const ANNOUNCED_ROOTS = new WeakSet<Context>()

/**
 * The opener child's program; it imports the `open` package by the file URL passed as its first argument.
 * The URL is resolved here, where `open` is a dependency, because the child runs with no module context.
 */
const BROWSER_OPENER_PROGRAM = `
try {
  const { default: open } = await import(process.argv[1])
  const launcher = await open(process.argv[2])
  if (process.platform === 'win32') {
    // open resolves at PowerShell spawn; keep it referenced until that launcher hands the URL to Windows.
    const code = launcher.exitCode ?? await new Promise((resolve, reject) => {
      function onError(error) {
        launcher.off('close', onClose)
        reject(error)
      }
      function onClose(code) {
        launcher.off('error', onError)
        resolve(code)
      }
      launcher.ref()
      launcher.once('error', onError)
      launcher.once('close', onClose)
    })
    if (code !== 0) throw new Error('browser operating-system launcher exited with code ' + String(code))
  }
  process.exitCode = 0
} catch (error) {
  // The parent turns this exit into the manual-URL warning.
  console.error(error)
  process.exitCode = 1
}
`

/**
 * The built front end is workspace knowledge of this bundle: anchored on the front-end package manifest, not
 * configured. Existence is a request-time concern, because the fallback owner reads files per request.
 * @returns absolute path of `index.html` in the front end's `dist/`.
 */
function resolveDistIndex(): string {
  const require = createRequire(import.meta.url)
  try {
    return join(dirname(require.resolve('@game-agent/web-frontend/package.json')), 'dist', 'index.html')
  } catch {
    /* v8 ignore next 2 -- reachable only when the front-end package is absent from the checkout */
    throw new Error('web-app: @game-agent/web-frontend is not resolvable from this composition')
  }
}

/** Start the platform opener in a child process without forwarding runtime credentials. */
function spawnBrowserLauncher(url: string): ChildProcess {
  const require = createRequire(import.meta.url)
  const opener = pathToFileURL(require.resolve('open')).href
  return spawn(process.execPath, [
    '--input-type=module',
    '--eval', BROWSER_OPENER_PROGRAM,
    '--', opener, url,
  ], {
    env: scrubbedParentEnv(),
    stdio: ['ignore', 'inherit', 'pipe'],
  })
}

/** Hand one URL to the operating system's default browser. */
async function openBrowser(url: string, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  const launcher = spawnBrowserLauncher(url)
  let launcherStderr = ''
  launcher.stderr?.setEncoding('utf8')
  launcher.stderr?.on('data', (chunk: string) => { launcherStderr += chunk })
  await new Promise<void>((resolve, reject) => {
    const abort = (): void => { launcher.kill() }
    function onError(error: Error): void {
      launcher.off('close', onClose)
      signal?.removeEventListener('abort', abort)
      reject(error)
    }
    function onClose(code: number | null): void {
      launcher.off('error', onError)
      signal?.removeEventListener('abort', abort)
      if (signal?.aborted) {
        reject(signal.reason instanceof Error ? signal.reason : new Error('Browser handoff cancelled', { cause: signal.reason }))
        return
      }
      if (code !== 0) {
        const firstLine = launcherStderr.trim().split(/\r?\n/u)[0]
        const reason = firstLine === undefined || firstLine === ''
          ? `browser launcher exited with code ${String(code)}`
          : firstLine.replace(/^(?:[A-Za-z]*Error):\s*/u, '')
        reject(new Error(reason))
        return
      }
      if (launcherStderr !== '') process.stderr.write(launcherStderr)
      resolve()
    }
    launcher.once('error', onError)
    launcher.once('close', onClose)
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) abort()
  })
}

/** Seams that tests replace: the front-end location and the browser opener. */
export const internals: {
  resolveDistIndex: () => string
  openBrowser: (url: string, signal?: AbortSignal) => Promise<void>
} = { resolveDistIndex, openBrowser }

/**
 * Mount the web runtime: front-end serving, the shell variable, and the default-browser handoff.
 * @param ctx - plugin context carrying the webServer service.
 * @param config - validated {@link Config}.
 */
export function apply(ctx: Context, config: Config): void {
  // The schema validates a present string; an explicit YAML `null` bypasses the string transform and means unset.
  const publicUrl = config.publicUrl ?? undefined
  const appRootUrl = (): string => publicUrl ?? `${ctx.webServer.getOrigin()}/`
  ctx.provide('webApp', { getAdvertisedUrl: appRootUrl } satisfies WebApp)
  ctx.plugin(FrontendStatic, { distIndex: internals.resolveDistIndex() })
  if (config.surfaceContext) {
    ctx.inject(['shellEnv'], (runtimeCtx) => {
      runtimeCtx.shellEnv.register({
        name: 'web-runtime',
        variables: {
          [GAME_AGENT_WEB_URL]: { description: 'Advertised URL of the game-agent browser UI serving this session.' },
        },
        resolve: () => ({ [GAME_AGENT_WEB_URL]: appRootUrl() }),
      })
    })
  }
  // The bind URL belongs to this host. Under SSH, the operator reaches it through a local forwarding address that
  // this process cannot derive.
  if (!config.openBrowser || launchedThroughSsh(launchEnvironmentOf(ctx))) return
  const lifetime = new AbortController()
  let opening: Promise<void> | undefined
  ctx.effect(() => async () => {
    lifetime.abort()
    await opening
  }, 'web-app: browser handoff')
  const handOff = (): void => {
    if (lifetime.signal.aborted || ctx.get('webServer') === undefined || ANNOUNCED_ROOTS.has(ctx[Context.root])) return
    ANNOUNCED_ROOTS.add(ctx[Context.root])
    // The host runtime prints the entries; this only collects them again to pick the one a browser opens.
    const entries: WebEntryUrl[] = []
    ctx.emit(ctx.webServer, 'webserver/entry-url', appRootUrl(), entries)
    const entry = entries.find(candidate => candidate.open)
    if (entry === undefined) return
    process.stdout.write('game-agent web: opening the default browser; pass --no-open to disable\n')
    opening = internals.openBrowser(entry.url, lifetime.signal).catch((error: unknown) => {
      if (lifetime.signal.aborted) return
      const reason = (error instanceof Error ? error.message : String(error)).replaceAll(entry.url, '[access URL]')
      process.stderr.write(`web-app: could not open the default browser because ${reason}; use the access URL printed at startup\n`)
    })
  }
  const settled = ctx.get('loader')?.await()
  if (settled === undefined) handOff()
  else {
    void settled.then(async () => {
      if (lifetime.signal.aborted) return
      await auditStartupEntries(ctx[Context.root], 'game-agent web', () => {})
      handOff()
    }).catch(() => {
      // The Loader and startup audit own failure diagnostics; a failed startup opens nothing.
    })
  }
}
