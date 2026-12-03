/**
 * @game-agent/host-app — the long-lived host bundle's runtime plugin plus the
 * bundle patch (`game-agent.patch.yml`, declared by the
 * `gameAgent.bundle.patch` manifest field). Once the Loader tree settles and
 * the startup audit passes, the plugin collects the entry URLs that
 * authentication providers contribute for the advertised root, prints them,
 * and writes the first one to the access file that local clients read. The
 * access file is owner-only and is removed when the plugin unloads; a process
 * that is killed without unloading leaves it behind, and the stale token in it
 * no longer authenticates because each host process issues a new one. A
 * non-loopback plain-HTTP bind prints an exposure warning. The bundle serves no
 * browser front end.
 * @module @game-agent/host-app
 */

import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { Context } from '@game-agent/kernel'
import z from '@game-agent/schema'
import { auditStartupEntries } from '@game-agent/app-boot'
import { writeFileAtomic } from '@game-agent/atomic-write'
import { bindUrlHost, isLoopbackHost, type WebEntryUrl } from '@game-agent/host-webserver'
import { parsePublicUrl } from './public-url.ts'
import { internals } from './runtime-internals.ts'

/** Stable Kernel plugin name. */
export const name = 'host-runtime'

/** Services required before the runtime can publish its access URL. */
export const inject = ['webServer']

/** Directory under the game-agent home that holds one access file per profile. */
export const ACCESS_FILE_DIR = 'attach'

/** Plugin config: deployment settings plus per-invocation command-line values. */
export interface Config {
  /** Print the entry URLs once the tree settles. */
  printUrl?: boolean
  /**
   * Write the first entry URL to `<accessFileHome>/attach/<accessFileName>.url`
   * with owner-only permissions, and remove it on unload. Absent disables the file.
   */
  accessFileHome?: string
  /** Profile name naming the access file and prefixing the runtime's messages (default `host`). */
  accessFileName?: string
  /**
   * Canonical HTTP(S) root to advertise instead of the listener origin, for
   * example `https://app.example/ui/`, normalized to end in `/`. Configures no
   * routing or authentication. Absent or YAML `null` advertises the bind address.
   */
  publicUrl?: string
}

export const Config: z<Config> = z.object({
  printUrl: z.boolean().default(true),
  accessFileHome: z.string(),
  accessFileName: z.string().default('host'),
  publicUrl: z.transform(z.string(), value => parsePublicUrl(value).href),
})

/** Process-wide guard so a reloaded runtime row announces its root once. */
const ANNOUNCED_ROOTS = new WeakSet<Context>()

/**
 * Resolve the access file a profile's host writes.
 * @param home - the game-agent home directory.
 * @param profile - the profile name.
 * @returns the absolute access file path.
 */
export function accessFilePath(home: string, profile: string): string {
  return join(home, ACCESS_FILE_DIR, `${profile}.url`)
}

/**
 * Mount the host runtime: entry URL publication and the access file.
 * @param ctx - plugin context carrying the webServer service.
 * @param config - validated {@link Config}.
 */
export function apply(ctx: Context, config: Config): void {
  // The schema validates a present string; an explicit YAML `null` bypasses
  // the string transform and reaches here, meaning unset.
  const publicUrl = config.publicUrl ?? undefined
  // Messages name the profile that printed them, like the access URL line the token provider labels.
  const prefix = `game-agent ${config.accessFileName ?? 'host'}`
  const boundHost = ctx.webServer.host
  if (publicUrl === undefined && bindUrlHost(boundHost) === undefined) {
    throw new Error(
      `host-runtime: bind address ${JSON.stringify(boundHost)} carries an interface zone id, which no URL can express;`
      + ' pass --public-url with the root clients actually reach it through',
    )
  }
  if (ctx.webServer.protocol === 'http:' && !isLoopbackHost(boundHost)) {
    internals.stderr.write(`${prefix}: listening on ${boundHost} over plain HTTP; restrict this port to a trusted proxy or network\n`)
  }
  const appRootUrl = (): string => publicUrl ?? `${ctx.webServer.getOrigin()}/`
  const accessFile = config.accessFileHome === undefined
    ? undefined
    : accessFilePath(config.accessFileHome, config.accessFileName ?? 'host')
  const lifetime = new AbortController()
  let writing: Promise<void> | undefined
  ctx.effect(() => async () => {
    lifetime.abort()
    await writing?.catch(() => {})
    if (accessFile !== undefined) await rm(accessFile, { force: true })
  }, 'host-runtime: access URL')

  const announce = (): void => {
    if (lifetime.signal.aborted || ctx.get('webServer') === undefined || ANNOUNCED_ROOTS.has(ctx[Context.root])) return
    const entries: WebEntryUrl[] = []
    ctx.emit(ctx.webServer, 'webserver/entry-url', appRootUrl(), entries)
    ANNOUNCED_ROOTS.add(ctx[Context.root])
    if (config.printUrl ?? true) {
      for (const entry of entries) internals.stdout.write(`${entry.label}: ${entry.url}\n`)
    }
    const first = entries[0]
    if (accessFile === undefined) return
    if (first === undefined) {
      internals.stderr.write(`${prefix}: no authentication provider contributed an access URL; no access file was written\n`)
      return
    }
    writing = writeFileAtomic(accessFile, `${first.url}\n`, { mode: 0o600, dirMode: 0o700 })
      .then(() => {
        if (config.printUrl ?? true) internals.stdout.write(`${prefix}: access URL saved to ${accessFile}\n`)
      })
      .catch((error: unknown) => {
        internals.stderr.write(`${prefix}: could not write the access file ${accessFile}: ${error instanceof Error ? error.message : String(error)}\n`)
      })
  }

  const settled = ctx.get('loader')?.await()
  if (settled === undefined) announce()
  else {
    void settled.then(async () => {
      if (lifetime.signal.aborted) return
      await auditStartupEntries(ctx[Context.root], prefix, () => {})
      announce()
    }).catch(() => {
      // The Loader and startup audit own failure diagnostics; a failed startup stays unpublished.
    })
  }
}
