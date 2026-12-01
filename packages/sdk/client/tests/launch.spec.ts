/** Public gameAgent launch resolution for the TypeScript SDK. */

import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_INITIALIZE_TIMEOUT_MS,
  installedGameAgentBin,
  resolveGameAgentNodeLaunchFromManifests,
  resolveGameAgentBinFromManifests,
  resolveGameAgentLaunch,
} from '../src/launch.ts'

const cleanups: string[] = []
afterEach(() => {
  for (const path of cleanups.splice(0)) rmSync(path, { recursive: true, force: true })
})

function manifestPair(gameAgent: object, client: object): { gameAgentUrl: string; clientUrl: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'game-agent-sdk-manifests-'))
  cleanups.push(root)
  const gameAgentPath = join(root, 'game-agent-package.json')
  const clientPath = join(root, 'client-package.json')
  writeFileSync(gameAgentPath, JSON.stringify(gameAgent))
  writeFileSync(clientPath, JSON.stringify(client))
  return {
    gameAgentUrl: pathToFileURL(gameAgentPath).href,
    clientUrl: pathToFileURL(clientPath).href,
    root,
  }
}

describe('SDK gameAgent launch resolution', () => {
  it('resolves the same-version installed gameAgent entry by default', () => {
    const bin = installedGameAgentBin()
    expect(bin.endsWith(join('apps', 'cli', 'lib', 'main.js'))).toBe(true)
    const launch = resolveGameAgentLaunch()
    expect(launch.command).toBe(process.execPath)
    expect(launch.args).toEqual(existsSync(bin)
      ? [bin, '--profile', 'sdk']
      : [
        '--conditions=@game-agent/source', '--import', import.meta.resolve('tsx/esm'), resolve(bin, '..', '..', 'src/main.ts'),
        '--profile', 'sdk',
        '--patch', resolve(bin, '..', '..', 'src/sdk-source.game-agent.patch.yml'),
      ])
    expect(launch.initializeTimeoutMs).toBe(DEFAULT_INITIALIZE_TIMEOUT_MS)
    expect(launch.description).toBe('gameAgent profile "sdk"')
  })

  it('makes every filesystem input absolute before spawn and preserves patch order', () => {
    const caller = resolve('/tmp', 'sdk-launch-caller')
    const launch = resolveGameAgentLaunch({
      gameAgentBin: './bin/gameAgent',
      profile: 'custom-sdk',
      patches: ['./first.yml', '../second.yml'],
      gameAgentHome: './home',
      processCwd: './worker',
      env: { PATH: '/bin', GAME_AGENT_HOME: '/stale' },
      initializeTimeoutMs: 123,
      requestTimeoutMs: 456,
      shutdownTimeoutMs: 789,
      disposeEofGraceMs: 12,
      disposeGraceMs: 34,
    }, caller)
    expect(launch).toMatchObject({
      command: process.execPath,
      args: [
        join(caller, 'bin/gameAgent'),
        '--profile', 'custom-sdk',
        '--patch', join(caller, 'first.yml'),
        '--patch', resolve(caller, '../second.yml'),
      ],
      cwd: join(caller, 'worker'),
      description: 'gameAgent profile "custom-sdk"',
      initializeTimeoutMs: 123,
      requestTimeoutMs: 456,
      shutdownTimeoutMs: 789,
      disposeEofGraceMs: 12,
      disposeGraceMs: 34,
    })
    expect(launch.environment()).toEqual({ PATH: '/bin', GAME_AGENT_HOME: join(caller, 'home') })
  })

  it('falls back to the same package source entry through an absolute tsx loader', () => {
    const pair = manifestPair({ version: '1.0.0', bin: 'lib/bin.js' }, { version: '1.0.0' })
    const sourceBin = join(pair.root, 'src/main.ts')
    const sourcePatch = join(pair.root, 'src/sdk-source.game-agent.patch.yml')
    const sourceTsconfig = join(pair.root, 'tsconfig.json')
    mkdirSync(join(pair.root, 'src'))
    writeFileSync(sourceBin, '')
    writeFileSync(sourcePatch, '[]\n')
    writeFileSync(sourceTsconfig, '{}\n')

    expect(resolveGameAgentNodeLaunchFromManifests(pair.gameAgentUrl, pair.clientUrl, 'file:///tsx-loader.mjs'))
      .toEqual({
        nodeArgs: ['--conditions=@game-agent/source', '--import', 'file:///tsx-loader.mjs', sourceBin],
        patches: [sourcePatch],
        environment: { TSX_TSCONFIG_PATH: sourceTsconfig },
      })
    expect(resolveGameAgentNodeLaunchFromManifests(pair.gameAgentUrl, pair.clientUrl))
      .toEqual({
        nodeArgs: ['--conditions=@game-agent/source', '--import', import.meta.resolve('tsx/esm'), sourceBin],
        patches: [sourcePatch],
        environment: { TSX_TSCONFIG_PATH: sourceTsconfig },
      })
  })

  it('uses the built entry when the manifest bin exists', () => {
    const pair = manifestPair({ version: '1.0.0', bin: 'lib/bin.js' }, { version: '1.0.0' })
    const bin = join(pair.root, 'lib/bin.js')
    mkdirSync(join(pair.root, 'lib'))
    writeFileSync(bin, '')

    expect(resolveGameAgentNodeLaunchFromManifests(pair.gameAgentUrl, pair.clientUrl)).toEqual({
      nodeArgs: [bin],
      patches: [],
      environment: {},
    })
  })

  it.each([0, 1, 2])('fails loud when a source launch is missing required file set %s', (presentCount) => {
    const pair = manifestPair({ version: '1.0.0', bin: 'lib/bin.js' }, { version: '1.0.0' })
    mkdirSync(join(pair.root, 'src'))
    const sourceFiles = ['src/main.ts', 'src/sdk-source.game-agent.patch.yml', 'tsconfig.json']
    for (const source of sourceFiles.slice(0, presentCount)) writeFileSync(join(pair.root, source), '')
    expect(() => resolveGameAgentNodeLaunchFromManifests(pair.gameAgentUrl, pair.clientUrl, 'file:///tsx-loader.mjs'))
      .toThrow('is missing its built executable')
  })

  it('reads explicit and inherited environments when the child starts', () => {
    const explicit: NodeJS.ProcessEnv = { MARKER: 'before' }
    const explicitLaunch = resolveGameAgentLaunch({ gameAgentBin: '/bin/gameAgent', env: explicit })
    explicit.MARKER = 'after'
    expect(explicitLaunch.environment().MARKER).toBe('after')

    const inheritedLaunch = resolveGameAgentLaunch({ gameAgentBin: '/bin/gameAgent' })
    process.env.GAME_AGENT_SDK_LATE_ENV_TEST = 'late'
    try {
      expect(inheritedLaunch.environment().GAME_AGENT_SDK_LATE_ENV_TEST).toBe('late')
    } finally {
      delete process.env.GAME_AGENT_SDK_LATE_ENV_TEST
    }
  })

  it.each([2, '2.0.0'])(
    'rejects a gameAgent version that differs from the client (%j)',
    (version) => {
      const pair = manifestPair({ version, bin: 'bin.js' }, { version: '1.0.0' })
      expect(() => resolveGameAgentBinFromManifests(pair.gameAgentUrl, pair.clientUrl))
        .toThrow(`requires the same gameAgent version, got ${String(version)}`)
    },
  )

  it('accepts the string npm bin form', () => {
    const pair = manifestPair({ version: '1.0.0', bin: './bin.js' }, { version: '1.0.0' })
    expect(resolveGameAgentBinFromManifests(pair.gameAgentUrl, pair.clientUrl)).toBe(join(pair.root, 'bin.js'))
  })

  it.each([null, {}, ''])(
    'rejects a manifest without a usable gameAgent executable (%j)',
    (bin) => {
      const pair = manifestPair({ version: '1.0.0', bin }, { version: '1.0.0' })
      expect(() => resolveGameAgentBinFromManifests(pair.gameAgentUrl, pair.clientUrl))
        .toThrow('declares no gameAgent executable')
    },
  )
})
