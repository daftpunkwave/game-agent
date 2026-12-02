/**
 * Responsibilities: Keep the Host and Client compiler faces apart. Both faces merge services into the kernel `Context`
 * under the same keys with different types, so a program that sees both faces fails with type conflicts far from
 * their cause. This module reports the cause at the import or project reference that introduces it.
 * Contracts: `faceViolations(root)` returns repository-relative diagnostics for:
 * - a Client file (`src/client/**`, `src/**` of a Client package, or a `*.client.*` test) importing a Host entry, a
 *   Host source, or a relative Host module of a Dual package that reaches a kernel augmentation;
 * - a Host file (Host sources and every other test) importing a `./client` entry, a Client package, or a Client
 *   source of a Dual package that reaches a kernel augmentation;
 * - a project reference that enters a Dual package through the face file of the other face, or through its
 *   file-less `tsconfig.json`.
 * A module is neutral, and allowed from either face, when neither it nor anything it reaches declares a kernel
 * augmentation; the walk follows relative imports and imports of Dual Host entries. Single-face packages such as the
 * kernel and the protocol types are shared leaves that both programs compile, and their augmentations do not
 * conflict, so the walk stops there.
 * The face of a package is read from its project files: `tsconfig.host.json` plus `tsconfig.client.json` mark a Dual
 * package, and a `tsconfig.json` extending `tsconfig.base.client.json` or `tsconfig.base.client-node.json` marks a
 * Client package.
 * `clientDeclarationViolations(root)` returns diagnostics for the `gameAgent.client` manifest declaration:
 * - only the keys `platform`, `inject`, `external`, and `immediately`; `platform` is `"web"` (browser code) or
 *   `"node"` (a Client package that runs under Node.js, such as a terminal client); `inject` and `external` are string
 *   arrays and `immediately` a boolean;
 * - a `"web"` package exports a `./client` entry, the bundle a browser loads;
 * - a `"node"` package lives in the `client` group, has no `src/client/` directory, exports no `./client` entry, sets
 *   none of `inject`, `external`, and `immediately` (they describe a browser bundle), and declares each `bin` command
 *   as `./lib/<name>.js` with a matching `src/<name>.ts` that starts with `#!/usr/bin/env node` and is not exported;
 * - a Host package or application may declare a Client package in a runtime section (`dependencies`,
 *   `optionalDependencies`, or `peerDependencies`) only when that package is `"node"` and declares at least one `bin`
 *   command: Host code then reaches it as a separate process (resolving its manifest), never by importing it;
 * - a test that is not a `*.client.*` file must not import the sources of a Client package by relative path: the
 *   Host program compiles it.
 * Constraints: Static text analysis; run from the repository root after `pnpm sync:projects`. Type-only imports count:
 * a type pulls the declaring module's `Context` augmentation into the program just like a value import.
 */
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'
import { compareCodeUnits } from '../packages/kernel/kit/src/order.ts'

type Face = 'host' | 'client'
type Shape = 'host' | 'client' | 'dual'

/** Base project files whose extension marks a single-face Client package: browser code, and Node-hosted Client code. */
const CLIENT_BASES = ['/tsconfig.base.client.json', '/tsconfig.base.client-node.json'] as const
/** Values of `gameAgent.client.platform`. */
const CLIENT_PLATFORMS = ['web', 'node'] as const
/** Keys of `gameAgent.client`. `inject` and `immediately` describe a browser bundle row. */
const CLIENT_DECLARATION_KEYS = ['platform', 'inject', 'immediately', 'external'] as const
/** First line of a `bin` source file. */
const NODE_SHEBANG = '#!/usr/bin/env node'

interface FacePackage {
  readonly name: string
  readonly dir: string
  readonly shape: Shape
  /** Entries other than `./client` that resolve outside `src/client/`: only the Host face compiles them. */
  readonly hostEntries: ReadonlySet<string>
  /** Entries that resolve under `src/client/`. */
  readonly clientEntries: ReadonlySet<string>
}

/** Module specifiers a file imports or re-exports, static and dynamic, as the TypeScript scanner reads them. */
function importSpecifiers(text: string): string[] {
  return ts.preProcessFile(text, true, true).importedFiles.map((file) => file.fileName)
}

const toPosix = (path: string): string => path.replaceAll('\\', '/')

/** Workspace packages by name, filled by {@link faceViolations} before any neutrality walk. */
const workspaceByName = new Map<string, FacePackage>()

async function readJson<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return undefined
  }
}

async function exists(path: string): Promise<boolean> {
  return readFile(path).then(() => true, () => false)
}

async function listDirectories(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

async function listTypeScript(path: string): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true, recursive: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isFile() && /\.(ts|tsx|mts|cts)$/.test(entry.name) && !entry.name.endsWith('.d.ts'))
    .map((entry) => join(entry.parentPath, entry.name))
}

function sourceTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (value === null || typeof value !== 'object') return undefined
  const conditions = value as Record<string, unknown>
  const source = conditions['@game-agent/source']
  return typeof source === 'string' ? source : undefined
}

async function loadFacePackage(dir: string): Promise<FacePackage | undefined> {
  const manifest = await readJson<{ name?: string; exports?: Record<string, unknown> }>(join(dir, 'package.json'))
  if (manifest?.name === undefined) return undefined
  let shape: Shape = 'host'
  if (await exists(join(dir, 'tsconfig.host.json')) && await exists(join(dir, 'tsconfig.client.json'))) shape = 'dual'
  else {
    const extendsPath = (await readJson<{ extends?: string }>(join(dir, 'tsconfig.json')))?.extends ?? ''
    if (CLIENT_BASES.some((base) => extendsPath.endsWith(base))) shape = 'client'
  }
  const hostEntries = new Set<string>()
  const clientEntries = new Set<string>()
  for (const [subpath, value] of Object.entries(manifest.exports ?? {})) {
    if (subpath.includes('*') || subpath === './package.json') continue
    const target = sourceTarget(value)
    if (target === undefined || !/\.(ts|tsx)$/.test(target)) continue
    if (target.startsWith('./src/client/')) clientEntries.add(subpath)
    else hostEntries.add(subpath)
  }
  return { name: manifest.name, dir, shape, hostEntries, clientEntries }
}

function packageNameOf(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? specifier
}

/** Face that compiles a file: the Client face for Client sources and `*.client.*` tests, otherwise the Host face. */
function fileFace(item: FacePackage, file: string): Face {
  const local = toPosix(relative(item.dir, file))
  if (local.startsWith('tests/')) return /\.client\.(?:[a-z]+\.)?[cm]?tsx?$/.test(local) ? 'client' : 'host'
  if (local.startsWith('src/client/') || item.shape === 'client') return 'client'
  return 'host'
}

/**
 * Whether a Client module of a Dual package is neutral: it neither declares a kernel augmentation nor reaches one
 * through its relative imports, so Host code may use it (for example a request encoder shared by both ends of a
 * test, or a Client entry that installs the same service class the Host face installs).
 */
async function isNeutralClientModule(file: string): Promise<boolean> {
  return isNeutralModule(file)
}

/**
 * Collect every face violation in the workspace at `root`.
 * @param root - repository root.
 * @returns repository-relative diagnostics, sorted.
 */
export async function faceViolations(root: string): Promise<string[]> {
  const packages: FacePackage[] = []
  for (const group of await listDirectories(join(root, 'packages'))) {
    for (const name of await listDirectories(join(root, 'packages', group))) {
      const item = await loadFacePackage(join(root, 'packages', group, name))
      if (item !== undefined) packages.push(item)
    }
  }
  for (const name of await listDirectories(join(root, 'apps'))) {
    const item = await loadFacePackage(join(root, 'apps', name))
    if (item !== undefined) packages.push(item)
  }
  const byName = new Map(packages.map((item) => [item.name, item]))
  workspaceByName.clear()
  for (const [name, item] of byName) workspaceByName.set(name, item)
  const violations: string[] = []
  for (const item of packages) {
    for (const kind of ['src', 'tests']) {
      for (const file of await listTypeScript(join(item.dir, kind))) {
        const where = toPosix(relative(root, file))
        if (where.includes('/tests/fixtures/')) continue
        const face = fileFace(item, file)
        const text = await readFile(file, 'utf8')
        for (const specifier of importSpecifiers(text)) {
          if (specifier.startsWith('.')) {
            if (item.shape === 'dual') {
              const resolved = resolve(dirname(file), specifier)
              const local = toPosix(relative(item.dir, resolved))
              if (face === 'host' && local.startsWith('src/client/') && !await isNeutralClientModule(resolved)) {
                violations.push(`${where}: ${specifier} is a Client source of ${item.name} that reaches a kernel augmentation; a Host file must not import it (move the test to a *.client.* file)`)
              } else if (face === 'client' && local.startsWith('src/') && !local.startsWith('src/client/') && !await isNeutralModule(resolved)) {
                violations.push(`${where}: ${specifier} is a Host source of ${item.name} that reaches a kernel augmentation; a Client file must not import it`)
              }
            }
            continue
          }
          const target = byName.get(packageNameOf(specifier))
          if (target === undefined) continue
          const subpath = `.${specifier.slice(target.name.length)}`
          if (subpath.startsWith('./src/')) {
            const clientModule = subpath.startsWith('./src/client/')
            if (target.shape === 'dual' && face === 'client' && !clientModule && !await isNeutralModule(join(target.dir, subpath))) {
              violations.push(`${where}: ${specifier} is a Host source of ${target.name} that reaches a kernel augmentation; a Client file may only import its ./client entry, modules under src/client/, or Host modules free of augmentations`)
            } else if (target.shape === 'dual' && face === 'host' && clientModule && !await isNeutralClientModule(join(target.dir, subpath))) {
              violations.push(`${where}: ${specifier} is a Client source of ${target.name} that reaches a kernel augmentation; a Host file must not import it (move the test to a *.client.* file)`)
            }
            continue
          }
          if (face === 'client' && target.shape === 'dual' && target.hostEntries.has(subpath) && !await isNeutralHostEntry(target, subpath)) {
            violations.push(`${where}: ${specifier} is a Host entry of ${target.name} that reaches a kernel augmentation; a Client file may only import its ./client entry or a Host entry free of augmentations`)
          } else if (face === 'host' && target.clientEntries.has(subpath)) {
            violations.push(`${where}: ${specifier} is a Client entry of ${target.name}; a Host file must not import it (move the test to a *.client.* file or the code under src/client/)`)
          } else if (face === 'host' && target.shape === 'client') {
            violations.push(`${where}: ${target.name} is a Client package; a Host file must not import it`)
          }
        }
      }
    }
  }
  violations.push(...await referenceViolations(root, packages))
  return violations.sort(compareCodeUnits)
}

/**
 * Whether a Host entry of a Dual package is neutral: its source file neither declares a kernel augmentation nor
 * reaches one through relative imports (a type-only `./types` entry shared by both faces, for example).
 */
async function isNeutralHostEntry(target: FacePackage, subpath: string): Promise<boolean> {
  const manifest = await readJson<{ exports?: Record<string, unknown> }>(join(target.dir, 'package.json'))
  const source = sourceTarget(manifest?.exports?.[subpath])
  if (source === undefined) return false
  return isNeutralModule(join(target.dir, source))
}

/**
 * Whether a module is safe for either face: neither it nor any module it reaches declares a kernel augmentation of
 * one face. The walk follows relative imports and imports of a Dual package's Host entries, whose augmentations
 * conflict with that package's Client face. Imports of single-face packages (the kernel, protocol and session
 * types) are shared leaves that both faces compile, so the walk stops there.
 */
async function isNeutralModule(file: string, seen = new Set<string>()): Promise<boolean> {
  if (seen.has(file)) return true
  seen.add(file)
  const text = await readFile(file, 'utf8').catch(() => undefined)
  if (text === undefined) return false
  if (/declare\s+module\s+['"]@game-agent\/kernel['"]/.test(text)) return false
  for (const specifier of importSpecifiers(text)) {
    if (specifier.startsWith('.')) {
      if (!await isNeutralModule(resolve(dirname(file), specifier), seen)) return false
      continue
    }
    const target = workspaceByName.get(packageNameOf(specifier))
    if (target?.shape !== 'dual') continue
    const subpath = `.${specifier.slice(target.name.length)}`
    if (!target.hostEntries.has(subpath)) continue
    const manifest = await readJson<{ exports?: Record<string, unknown> }>(join(target.dir, 'package.json'))
    const source = sourceTarget(manifest?.exports?.[subpath])
    if (source === undefined || !await isNeutralModule(join(target.dir, source), seen)) return false
  }
  return true
}

interface ClientManifest {
  readonly name?: string
  readonly bin?: unknown
  readonly exports?: Record<string, unknown>
  readonly dependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
  readonly gameAgent?: { readonly client?: unknown }
}

/** Manifest sections that install a package at run time, the same set `check-boundaries.ts` treats as runtime. */
const RUNTIME_SECTIONS = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const

/** Whether a manifest declares at least one `bin` command: a non-empty object of command names. */
function hasBinCommand(manifest: ClientManifest): boolean {
  return manifest.bin !== null && typeof manifest.bin === 'object' && !Array.isArray(manifest.bin) && Object.keys(manifest.bin).length > 0
}

interface DeclaredPackage {
  readonly item: FacePackage
  readonly group: string | undefined
  readonly manifest: ClientManifest
  /** The parsed `gameAgent.client.platform`, when the declaration is well formed enough to read it. */
  readonly platform: string | undefined
}

/** Every value an `exports` entry names under any condition, as package-relative paths. */
function exportTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (value === null || typeof value !== 'object') return []
  return Object.values(value as Record<string, unknown>).flatMap(exportTargets)
}

function isStringArray(value: unknown): boolean {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

/** Diagnostics for the shape of one `gameAgent.client` declaration, in manifest terms. */
function declarationShapeViolations(where: string, declaration: unknown): string[] {
  if (declaration === null || typeof declaration !== 'object' || Array.isArray(declaration)) return [`${where}: gameAgent.client must be an object`]
  const fields = declaration as Record<string, unknown>
  const violations: string[] = []
  for (const key of Object.keys(fields)) {
    if (!(CLIENT_DECLARATION_KEYS as readonly string[]).includes(key)) violations.push(`${where}: gameAgent.client.${key} is not a known key; use ${CLIENT_DECLARATION_KEYS.join(', ')}`)
  }
  if (!(CLIENT_PLATFORMS as readonly unknown[]).includes(fields['platform'])) violations.push(`${where}: gameAgent.client.platform must be "web" or "node"`)
  for (const key of ['inject', 'external']) {
    if (fields[key] !== undefined && !isStringArray(fields[key])) violations.push(`${where}: gameAgent.client.${key} must be an array of strings`)
  }
  if (fields['immediately'] !== undefined && typeof fields['immediately'] !== 'boolean') violations.push(`${where}: gameAgent.client.immediately must be a boolean`)
  return violations
}

/** Diagnostics for the layout and `bin` of a package that declares `gameAgent.client.platform: "node"`. */
async function nodeClientViolations(root: string, declared: DeclaredPackage): Promise<string[]> {
  const { item, group, manifest } = declared
  const where = toPosix(relative(root, join(item.dir, 'package.json')))
  const fields = manifest.gameAgent?.client as Record<string, unknown>
  const violations: string[] = []
  if (group !== 'client') violations.push(`${where}: a Node-hosted Client package (gameAgent.client.platform "node") belongs in packages/client/`)
  if ((await listTypeScript(join(item.dir, 'src', 'client'))).length > 0) violations.push(`${where}: a Node-hosted Client package has no src/client/ directory; all of src/ is Client code`)
  if (manifest.exports?.['./client'] !== undefined) violations.push(`${where}: a Node-hosted Client package exports no ./client entry; its entries are Client code already`)
  for (const key of ['inject', 'external', 'immediately']) {
    if (fields[key] !== undefined) violations.push(`${where}: gameAgent.client.${key} describes a browser bundle; a Node-hosted Client package does not set it`)
  }
  if (manifest.bin === undefined) return violations
  if (!hasBinCommand(manifest)) {
    violations.push(`${where}: bin must be a non-empty object mapping each command name to ./lib/<name>.js`)
    return violations
  }
  const exported = new Set(Object.values(manifest.exports ?? {}).flatMap(exportTargets))
  for (const [command, target] of Object.entries(manifest.bin as Record<string, unknown>)) {
    const match = typeof target === 'string' ? /^\.\/lib\/([a-z0-9][a-z0-9-]*)\.js$/.exec(target) : null
    if (match === null) {
      violations.push(`${where}: bin.${command} must be ./lib/<name>.js, compiled from src/<name>.ts`)
      continue
    }
    const source = `./src/${match[1] as string}.ts`
    const text = await readFile(join(item.dir, source), 'utf8').catch(() => undefined)
    if (text === undefined) violations.push(`${where}: bin.${command} needs its source ${source}`)
    else if (!text.startsWith(`${NODE_SHEBANG}\n`) && !text.startsWith(`${NODE_SHEBANG}\r\n`)) violations.push(`${where}: ${source} must start with "${NODE_SHEBANG}"`)
    if (exported.has(source) || exported.has(target as string)) violations.push(`${where}: ${source} is a bin entry and must not also be exported; export a module it calls instead`)
  }
  return violations
}

/**
 * Collect every violation of the `gameAgent.client` declaration rules in the workspace at `root`.
 * @param root - repository root.
 * @returns repository-relative diagnostics, sorted.
 */
export async function clientDeclarationViolations(root: string): Promise<string[]> {
  const located: { dir: string; group: string | undefined }[] = []
  for (const group of await listDirectories(join(root, 'packages'))) {
    for (const name of await listDirectories(join(root, 'packages', group))) located.push({ dir: join(root, 'packages', group, name), group })
  }
  for (const name of await listDirectories(join(root, 'apps'))) located.push({ dir: join(root, 'apps', name), group: undefined })
  const declared: DeclaredPackage[] = []
  for (const { dir, group } of located) {
    const item = await loadFacePackage(dir)
    const manifest = await readJson<ClientManifest>(join(dir, 'package.json'))
    if (item === undefined || manifest === undefined) continue
    const client = manifest.gameAgent?.client
    const platform = client !== null && typeof client === 'object' ? (client as Record<string, unknown>)['platform'] : undefined
    declared.push({ item, group, manifest, platform: typeof platform === 'string' ? platform : undefined })
  }
  const byName = new Map(declared.map((entry) => [entry.item.name, entry]))
  const violations: string[] = []
  for (const entry of declared) {
    const where = toPosix(relative(root, join(entry.item.dir, 'package.json')))
    if (entry.manifest.gameAgent?.client !== undefined) {
      const shape = declarationShapeViolations(where, entry.manifest.gameAgent.client)
      violations.push(...shape)
      if (shape.length === 0 && entry.platform === 'web' && entry.manifest.exports?.['./client'] === undefined) {
        violations.push(`${where}: gameAgent.client.platform "web" names a browser bundle; export it as ./client`)
      }
      if (shape.length === 0 && entry.platform === 'node') violations.push(...await nodeClientViolations(root, entry))
    }
    if (entry.item.shape !== 'client') {
      for (const section of RUNTIME_SECTIONS) {
        for (const name of Object.keys(entry.manifest[section] ?? {})) {
          const target = byName.get(name)
          if (target?.item.shape !== 'client') continue
          if (target.platform === 'node' && hasBinCommand(target.manifest)) continue
          violations.push(`${where}: ${section} declares the Client package ${name}; Host code may depend at run time only on a Node-hosted Client package with a bin, which it runs as a separate process`)
        }
      }
    }
    if (entry.item.shape === 'client') {
      for (const file of await listTypeScript(join(entry.item.dir, 'tests'))) {
        if (fileFace(entry.item, file) === 'client' || toPosix(file).includes('/tests/fixtures/')) continue
        for (const specifier of importSpecifiers(await readFile(file, 'utf8'))) {
          if (!specifier.startsWith('.')) continue
          const local = toPosix(relative(entry.item.dir, resolve(dirname(file), specifier)))
          if (local.startsWith('src/')) violations.push(`${toPosix(relative(root, file))}: ${specifier} is a source of the Client package ${entry.item.name}; import it from a *.client.* test`)
        }
      }
    }
  }
  return violations.sort(compareCodeUnits)
}

interface ProjectFile {
  readonly extends?: string
  readonly references?: readonly { readonly path?: string }[]
}

/** A project reference path from `fromDir`, written the way project files write it (`./` or `../` first). */
function projectPath(fromDir: string, target: string): string {
  const path = toPosix(relative(fromDir, target))
  return path.startsWith('.') ? path : `./${path}`
}

/** Project references that enter a Dual package through the wrong face file or its file-less solution. */
async function referenceViolations(root: string, packages: readonly FacePackage[]): Promise<string[]> {
  const dualDirs = packages.filter((item) => item.shape === 'dual').map((item) => item.dir)
  const violations: string[] = []
  const configs: { path: string; face: Face | undefined }[] = [
    { path: join(root, 'tsconfig.host.json'), face: 'host' },
    { path: join(root, 'tsconfig.client.json'), face: 'client' },
  ]
  for (const item of packages) {
    if (item.shape === 'dual') {
      configs.push({ path: join(item.dir, 'tsconfig.host.json'), face: 'host' }, { path: join(item.dir, 'tsconfig.client.json'), face: 'client' })
    } else {
      configs.push({ path: join(item.dir, 'tsconfig.json'), face: item.shape === 'client' ? 'client' : 'host' })
    }
  }
  for (const { path, face } of configs) {
    const config = await readJson<ProjectFile>(path)
    for (const reference of config?.references ?? []) {
      if (reference.path === undefined) continue
      const target = resolve(dirname(path), reference.path)
      const targetDir = target.endsWith('.json') ? dirname(target) : target
      if (!dualDirs.includes(targetDir)) continue
      const expected = join(targetDir, `tsconfig.${face}.json`)
      if (target !== expected) {
        violations.push(`${toPosix(relative(root, path))}: the project reference ${JSON.stringify(reference.path)} enters the Dual package ${toPosix(relative(root, targetDir))} from the ${face === 'host' ? 'Host' : 'Client'} face; reference ${JSON.stringify(projectPath(dirname(path), expected))} instead`)
      }
    }
  }
  return violations
}
