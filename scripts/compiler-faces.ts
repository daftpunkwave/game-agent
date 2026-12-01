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
 * package, and a `tsconfig.json` extending `tsconfig.base.client.json` marks a Client package.
 * Constraints: Static text analysis; run from the repository root after `pnpm sync:projects`. Type-only imports count:
 * a type pulls the declaring module's `Context` augmentation into the program just like a value import.
 */
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'
import { compareCodeUnits } from '../packages/kernel/kit/src/order.ts'

type Face = 'host' | 'client'
type Shape = 'host' | 'client' | 'dual'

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
  else if ((await readJson<{ extends?: string }>(join(dir, 'tsconfig.json')))?.extends?.endsWith('tsconfig.base.client.json') === true) shape = 'client'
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
