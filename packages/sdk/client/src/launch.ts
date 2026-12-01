/**
 * Resolve the public SDK launch configuration to one gameAgent subprocess.
 * @module @game-agent/sdk-client/launch
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { RigClientOptions } from './types.ts'

/** Default bound for a profile to answer the SDK initialize handshake. */
export const DEFAULT_INITIALIZE_TIMEOUT_MS = 10_000

/** Export condition under which workspace packages resolve to their TypeScript source. */
const SOURCE_CONDITION = '@game-agent/source'

/** Internal generic process launch used by the transport and fake-runtime tests. */
export interface RuntimeProcessOptions {
  command: string
  args: string[]
  cwd?: string
  /** Materialize the complete child environment when the client starts its subprocess. */
  environment: () => NodeJS.ProcessEnv
  description: string
  initializeTimeoutMs: number
  requestTimeoutMs?: number
  shutdownTimeoutMs?: number
  disposeEofGraceMs?: number
  disposeGraceMs?: number
}

/** Node argv plus internal profile patches required by one resolved gameAgent entry. */
export interface GameAgentNodeLaunch {
  /** Arguments before the profile selector. */
  nodeArgs: string[]
  /** Internal patches applied below caller-supplied patches. */
  patches: string[]
  /** Environment values required by the resolved entry mode. */
  environment: NodeJS.ProcessEnv
}

interface PackageManifest {
  version?: unknown
  bin?: unknown
}

/** Read a package manifest from one resolved package.json URL. */
function manifest(url: string): PackageManifest {
  return JSON.parse(readFileSync(fileURLToPath(url), 'utf8')) as PackageManifest
}

/**
 * Resolve and version-check a gameAgent executable from package manifests.
 * @param gameAgentManifestUrl - resolved URL of the gameAgent package manifest.
 * @param clientManifestUrl - resolved URL of the SDK client manifest.
 * @returns the absolute gameAgent executable path.
 */
export function resolveGameAgentBinFromManifests(gameAgentManifestUrl: string, clientManifestUrl: string): string {
  const gameAgentManifest = manifest(gameAgentManifestUrl)
  const clientManifest = manifest(clientManifestUrl)
  if (typeof gameAgentManifest.version !== 'string' || gameAgentManifest.version !== clientManifest.version) {
    throw new Error(`gameAgent SDK client ${String(clientManifest.version)} requires the same gameAgent version, got ${String(gameAgentManifest.version)}`)
  }
  const bin = typeof gameAgentManifest.bin === 'object' && gameAgentManifest.bin !== null
    ? (gameAgentManifest.bin as Record<string, unknown>)['game-agent']
    : gameAgentManifest.bin
  if (typeof bin !== 'string' || bin === '') throw new Error('@game-agent/cli declares no gameAgent executable')
  return resolve(dirname(fileURLToPath(gameAgentManifestUrl)), bin)
}

/**
 * Resolve and version-check the built gameAgent executable installed with this SDK.
 * @returns the absolute built executable path, whether or not it exists in a source checkout.
 */
export function installedGameAgentBin(): string {
  return resolveGameAgentBinFromManifests(
    import.meta.resolve('@game-agent/cli/package.json'),
    new URL('../package.json', import.meta.url).href,
  )
}

/**
 * Resolve the Node launch for one same-version gameAgent package.
 * @param gameAgentManifestUrl - resolved URL of the gameAgent package manifest.
 * @param clientManifestUrl - resolved URL of the SDK client manifest.
 * @param sourceLoaderUrl - optional absolute tsx loader URL for deterministic tests.
 * @returns built output, or the source entry plus its compatibility patch and tsx environment.
 */
export function resolveGameAgentNodeLaunchFromManifests(
  gameAgentManifestUrl: string,
  clientManifestUrl: string,
  sourceLoaderUrl?: string,
): GameAgentNodeLaunch {
  const bin = resolveGameAgentBinFromManifests(gameAgentManifestUrl, clientManifestUrl)
  if (existsSync(bin)) return { nodeArgs: [bin], patches: [], environment: {} }

  const packageDir = dirname(fileURLToPath(gameAgentManifestUrl))
  const sourceBin = resolve(packageDir, 'src/main.ts')
  const sourcePatch = resolve(packageDir, 'src/sdk-source.game-agent.patch.yml')
  const sourceTsconfig = resolve(packageDir, 'tsconfig.json')
  if (!existsSync(sourceBin) || !existsSync(sourcePatch) || !existsSync(sourceTsconfig)) {
    throw new Error(
      `@game-agent/cli is missing its built executable ${bin} and complete source launch files ${sourceBin}, ${sourcePatch}, ${sourceTsconfig}`,
    )
  }
  const loader = sourceLoaderUrl ?? import.meta.resolve('tsx/esm')
  // Workspace packages map their TypeScript source under the source export condition; tsx does not apply the
  // tsconfig's customConditions, so the source launch names the condition to Node itself.
  return {
    nodeArgs: [`--conditions=${SOURCE_CONDITION}`, '--import', loader, sourceBin],
    patches: [sourcePatch],
    environment: { TSX_TSCONFIG_PATH: sourceTsconfig },
  }
}

/**
 * Resolve the installed gameAgent package to a built or source Node launch.
 * @returns the launch descriptor for the current checkout or installed package.
 */
function installedGameAgentNodeLaunch(): GameAgentNodeLaunch {
  return resolveGameAgentNodeLaunchFromManifests(
    import.meta.resolve('@game-agent/cli/package.json'),
    new URL('../package.json', import.meta.url).href,
  )
}

/**
 * Resolve caller-relative filesystem inputs and construct canonical gameAgent argv.
 * @param options - public SDK launch options.
 * @param callerCwd - parent-process directory used for lexical resolution.
 * @returns one generic subprocess spec for the JSON-RPC transport.
 */
export function resolveGameAgentLaunch(
  options: RigClientOptions = {},
  callerCwd: string = process.cwd(),
): RuntimeProcessOptions {
  const profile = options.profile ?? 'sdk'
  const gameAgentLaunch = options.gameAgentBin === undefined
    ? installedGameAgentNodeLaunch()
    : { nodeArgs: [resolve(callerCwd, options.gameAgentBin)], patches: [], environment: {} }
  const patches = [
    ...gameAgentLaunch.patches,
    ...(options.patches ?? []).map(path => resolve(callerCwd, path)),
  ]
  const gameAgentHome = options.gameAgentHome === undefined ? undefined : resolve(callerCwd, options.gameAgentHome)
  return {
    command: process.execPath,
    args: [...gameAgentLaunch.nodeArgs, '--profile', profile, ...patches.flatMap(path => ['--patch', path])],
    ...options.processCwd === undefined ? {} : { cwd: resolve(callerCwd, options.processCwd) },
    environment: () => ({
      ...(options.env ?? process.env),
      ...gameAgentLaunch.environment,
      ...gameAgentHome === undefined ? {} : { GAME_AGENT_HOME: gameAgentHome },
    }),
    description: `gameAgent profile ${JSON.stringify(profile)}`,
    initializeTimeoutMs: options.initializeTimeoutMs ?? DEFAULT_INITIALIZE_TIMEOUT_MS,
    ...options.requestTimeoutMs === undefined ? {} : { requestTimeoutMs: options.requestTimeoutMs },
    ...options.shutdownTimeoutMs === undefined ? {} : { shutdownTimeoutMs: options.shutdownTimeoutMs },
    ...options.disposeEofGraceMs === undefined ? {} : { disposeEofGraceMs: options.disposeEofGraceMs },
    ...options.disposeGraceMs === undefined ? {} : { disposeGraceMs: options.disposeGraceMs },
  }
}
