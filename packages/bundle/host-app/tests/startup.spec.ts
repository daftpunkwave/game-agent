/**
 * The host command-line provider over a real Loader tree: its ordinary service
 * releases a consumer whose config reads `ctx.hostStartup` directly.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@game-agent/kernel'
import Loader from '@game-agent/kernel-loader'
import Include from '@game-agent/kernel-include'
import { internals, provideCmdline } from '@game-agent/cmdline'
import { afterEach, describe, expect, it } from 'vitest'
import { apply, hostCommand, HOST_STARTUP_SERVICE, resolveHostOptions, type HostStartupValues } from '../src/startup.ts'

/** What one fixture boot observed. */
interface Observed {
  exits: number[]
  out: string
  readerConfig?: unknown
}

const disposers: (() => Promise<void>)[] = []

/** Fixture tree roots, removed after their booted tree has been disposed. */
const tempDirs: string[] = []

afterEach(async () => {
  for (const dispose of disposers.splice(0)) await dispose()
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
  internals.stdout = process.stdout
  internals.stderr = process.stderr
})

/**
 * Mount the real provider and a consumer using injection-ordered config.
 * @param args - the invocation's inner arguments.
 * @returns the service value and observed consumer/process effects.
 */
async function bootProvider(args: string[]): Promise<{
  values: HostStartupValues | undefined
  observed: Observed
}> {
  const dir = mkdtempSync(join(tmpdir(), 'game-agent-host-startup-'))
  tempDirs.push(dir)
  const observed: Observed = { exits: [], out: '' }
  writeFileSync(join(dir, 'reader.mjs'), `
export function apply(_ctx, config) { globalThis.__hostStartupObserved.readerConfig = config }
`)
  // Node imports the fixture row outside Vite's source resolver, so delegate
  // to the source-plane plugin already imported by this test.
  writeFileSync(join(dir, 'provider.mjs'), `
export const name = 'host-startup'
export const inject = ['cmdlineArgs']
export const apply = ctx => globalThis.__hostStartupApply(ctx)
`)
  writeFileSync(join(dir, 'game-agent.yml'), [
    '- id: reader',
    `  name: ${pathToFileURL(join(dir, 'reader.mjs')).href}`,
    `  inject: [${HOST_STARTUP_SERVICE}]`,
    '  config:',
    "    host: !!js ctx.hostStartup.host ?? '127.0.0.1'",
    '    port: !!js ctx.hostStartup.port ?? 3080',
    '    publicUrl: !!js ctx.hostStartup.publicUrl',
    '    trustedHosts: !!js ctx.hostStartup.trustedHosts',
    '    tls: !!js ctx.hostStartup.tls',
    '- id: provider',
    `  name: ${pathToFileURL(join(dir, 'provider.mjs')).href}`,
    '',
  ].join('\n'))
  const observing = { write: (chunk: string) => { observed.out += chunk; return true } }
  internals.stdout = observing
  internals.stderr = observing
  const globals = globalThis as unknown as {
    __hostStartupApply: typeof apply
    __hostStartupObserved: Observed
  }
  globals.__hostStartupApply = apply
  globals.__hostStartupObserved = observed

  const ctx = new Context()
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  provideCmdline(ctx, { args, exit: code => void observed.exits.push(code) })
  await ctx.loader.create({ name: 'kernel:include', config: { path: pathToFileURL(join(dir, 'game-agent.yml')).href } })
  await ctx.loader.await()
  disposers.push(async () => { await ctx.fiber.dispose() })
  return {
    values: ctx.get(HOST_STARTUP_SERVICE) as HostStartupValues | undefined,
    observed,
  }
}

describe('host command-line provider', () => {
  it('publishes each flag and releases direct service expressions', async () => {
    const { values, observed } = await bootProvider([
      '--host', '127.0.0.1',
      '--port', '8080',
      '--trusted-host', 'lab.internal', 'lab-2.internal',
      '--trusted-host', '10.0.0.9',
      '--tls-cert', 'fullchain.pem',
      '--tls-key', 'private-key.pem',
    ])
    expect(values).toEqual({
      host: '127.0.0.1',
      port: 8080,
      trustedHosts: ['lab.internal', 'lab-2.internal', '10.0.0.9'],
      tls: { certFile: 'fullchain.pem', keyFile: 'private-key.pem' },
    })
    expect(observed.readerConfig).toEqual(values)
    expect(observed.exits).toEqual([])
  })

  // The webserver suite owns the wildcard spellings; the CLI only has to
  // refuse them by address value before any consumer activates.
  it.each(['0.0.0.0', '::ffff:0.0.0.0'])('rejects wildcard --host %s before activating consumers', async (host) => {
    const { values, observed } = await bootProvider(['--host', host])
    expect(observed.out).toContain(`error: --host ${host} is an unspecified (wildcard) address`)
    expect(values).toBeUndefined()
    expect(observed.readerConfig).toBeUndefined()
    expect(observed.exits).toEqual([1])
  })

  it('leaves deployment values to each consumer when flags omit them', async () => {
    const { values, observed } = await bootProvider([])
    expect(values).toEqual({ trustedHosts: [] })
    expect(observed.readerConfig).toEqual({
      host: '127.0.0.1',
      port: 3080,
      trustedHosts: [],
    })
  })

  it('prints its own help, names the access file, and leaves the consumer pending', async () => {
    const { values, observed } = await bootProvider(['--help'])
    expect(observed.out).toContain('game-agent --profile host')
    expect(observed.out).toContain('--public-url')
    expect(observed.out.replace(/\s+/g, ' ')).toContain('browser clients may use a path prefix, while game-agent attach requires the root path')
    expect(observed.out).toContain('--trusted-host')
    expect(observed.out).toContain('$GAME_AGENT_HOME/attach/host.url')
    expect(observed.out).not.toContain('--no-open')
    expect(values).toBeUndefined()
    expect(observed.readerConfig).toBeUndefined()
    expect(observed.exits).toEqual([0])
  })

  it('rejects a non-numeric port before the consumer activates', async () => {
    const { values, observed } = await bootProvider(['--port', 'abc'])
    expect(observed.out).toContain('--port must be a number')
    expect(values).toBeUndefined()
    expect(observed.readerConfig).toBeUndefined()
    expect(observed.exits).toEqual([1])
  })

  it('publishes --public-url as advertisement only, leaving the fence to --trusted-host', async () => {
    const { values, observed } = await bootProvider([
      '--public-url', 'https://host.example/ui',
      '--trusted-host', 'lab.internal',
    ])
    expect(values).toEqual({
      publicUrl: 'https://host.example/ui',
      trustedHosts: ['lab.internal'],
    })
    expect(observed.readerConfig).toEqual({
      host: '127.0.0.1',
      port: 3080,
      publicUrl: 'https://host.example/ui',
      trustedHosts: ['lab.internal'],
    })
    expect(observed.exits).toEqual([])
  })

  it.each(['--tls-cert', '--tls-key'])('rejects an unpaired %s before activating consumers', async (flag) => {
    const { values, observed } = await bootProvider([flag, 'server.pem'])
    expect(observed.out).toContain('--tls-cert and --tls-key must be supplied together')
    expect(values).toBeUndefined()
    expect(observed.readerConfig).toBeUndefined()
    expect(observed.exits).toEqual([1])
  })

  it('rejects a malformed --public-url before the consumer activates', async () => {
    // The parser's own suite owns the exhaustive spellings; the provider only
    // has to fail the invocation before any consumer activates.
    const { values, observed } = await bootProvider(['--public-url', '/web/ui'])
    expect(observed.out).toContain('error: --public-url must be an absolute http or https URL of the form http(s)://host[/prefix]')
    expect(values).toBeUndefined()
    expect(observed.readerConfig).toBeUndefined()
    expect(observed.exits).toEqual([1])
  })
})

describe('shared host command for layered bundles', () => {
  it('lets a layered bundle add its own flag and still validate the shared ones', () => {
    const program = hostCommand('web', 'Serve the browser UI.')
      .option('--no-open', 'do not open a browser')
      .exitOverride()
    program.parse(['--port', '0', '--no-open'], { from: 'user' })
    expect(resolveHostOptions(program)).toEqual({ port: 0, trustedHosts: [] })
    expect(program.opts<{ open: boolean }>().open).toBe(false)
    expect(program.name()).toBe('game-agent --profile web')
  })
})
