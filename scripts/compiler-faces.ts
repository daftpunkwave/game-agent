/**
 * Responsibilities: Keep the Host and Client compiler faces apart. Both faces merge services into the kernel `Context`
 * under some of the same keys with different types (`sessions`, `connection`, ...), so a program that sees both
 * declarations of a key resolves it by file order, silently or with a type conflict far from its cause. This module
 * reports the cause at the import or project reference that introduces it.
 * Contracts: `faceViolations(root)` returns repository-relative diagnostics for:
 * - an import, in a file of one face, that reaches a file of the other face declaring a kernel `Context` key that the
 *   importing face also declares; the diagnostic names the key and the declaring file. The walk follows the importing
 *   package's relative imports and its imports of other workspace packages, and within another package only the
 *   imported entry and its relative imports: what that package imports in turn is its own edge, reported where it
 *   is written when the package is itself checked;
 * - a project reference that enters a Dual package through the face file of the other face, or through its
 *   file-less `tsconfig.json`.
 * A file's face: `src/client/**` of a Dual package and `src/**` of a Client package are Client; tests named
 * `*.client.*`, and tests of a `client`-group package not named `*.host.*`, are Client; everything else is Host.
 * Keys only one face declares, and augmentations of interfaces other than `Context` (`Events`), are shared.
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
 *   command: Host code then reaches it as a separate process (resolving its manifest), never by importing it. Three
 *   declarations import nothing and are accepted as well: a bundle's dependency on a package its patch rows name (the
 *   Loader loads it by name), a Dual package's dependency on a package only its Client face imports, and a dependency
 *   on a package that exports no module (a built front end located through its manifest);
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
}

/** Module specifiers a file imports or re-exports, static and dynamic, as the TypeScript scanner reads them. */
function importSpecifiers(text: string): string[] {
  return ts.preProcessFile(text, true, true).importedFiles.map((file) => file.fileName)
}

const toPosix = (path: string): string => path.replaceAll('\\', '/')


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
  return { name: manifest.name, dir, shape }
}

function packageNameOf(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0] ?? specifier
}

/** Face that compiles a file: the Client face for Client sources and `*.client.*` tests, otherwise the Host face. */
function fileFace(item: FacePackage, file: string): Face {
  const local = toPosix(relative(item.dir, file))
  if (local.startsWith('tests/')) {
    if (/\.client\.(?:[a-z]+\.)?[cm]?tsx?$/.test(local)) return 'client'
    // Tests of a `client`-group package belong to the Client face unless they are named `*.host.*`.
    return /\/packages\/client\/[^/]+$/.test(toPosix(item.dir)) && !/\.host\.(?:[a-z]+\.)?[cm]?tsx?$/.test(local) ? 'client' : 'host'
  }
  if (local.startsWith('src/client/') || item.shape === 'client') return 'client'
  return 'host'
}

/** Kernel `Context` keys that a file declares in `declare module '@game-agent/kernel' { interface Context { ... } }`. */
function contextKeys(file: string, text: string): string[] {
  if (!/declare\s+module\s+['"]@game-agent\/kernel['"]/.test(text)) return []
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const keys: string[] = []
  for (const statement of source.statements) {
    if (!ts.isModuleDeclaration(statement) || !ts.isStringLiteral(statement.name) || statement.name.text !== '@game-agent/kernel') continue
    if (statement.body === undefined || !ts.isModuleBlock(statement.body)) continue
    for (const member of statement.body.statements) {
      if (!ts.isInterfaceDeclaration(member) || member.name.text !== 'Context') continue
      for (const property of member.members) {
        if (property.name !== undefined && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) keys.push(property.name.text)
      }
    }
  }
  return keys
}

/** A Context key declared across faces: the key, and the file of the other face that declares it. */
interface Conflict {
  readonly key: string
  readonly declarer: string
}

/** Workspace state shared by one {@link faceViolations} run. */
class FaceGraph {
  readonly byName: ReadonlyMap<string, FacePackage>
  readonly #byDir: ReadonlyMap<string, FacePackage>
  /** Context keys each face declares in its sources. */
  readonly declared: Record<Face, Set<string>> = { host: new Set(), client: new Set() }
  readonly #texts = new Map<string, string | undefined>()
  readonly #entries = new Map<string, Record<string, unknown> | undefined>()
  readonly #memo = new Map<string, Conflict | undefined>()

  constructor(packages: readonly FacePackage[]) {
    this.byName = new Map(packages.map((item) => [item.name, item]))
    this.#byDir = new Map(packages.map((item) => [resolve(item.dir), item]))
  }

  /** The package that owns a file, by its nearest package directory. */
  ownerOf(file: string): FacePackage | undefined {
    for (let dir = dirname(resolve(file)); ; dir = dirname(dir)) {
      const item = this.#byDir.get(dir)
      if (item !== undefined) return item
      if (dirname(dir) === dir) return undefined
    }
  }

  async text(file: string): Promise<string | undefined> {
    if (!this.#texts.has(file)) this.#texts.set(file, await readFile(file, 'utf8').catch(() => undefined))
    return this.#texts.get(file)
  }

  /** The source file an import resolves to through relative paths or workspace entries, if it is a workspace source. */
  async resolve(from: string, specifier: string): Promise<string | undefined> {
    if (specifier.startsWith('.')) return resolve(dirname(from), specifier)
    const target = this.byName.get(packageNameOf(specifier))
    if (target === undefined) return undefined
    const subpath = `.${specifier.slice(target.name.length)}`
    if (subpath.startsWith('./src/')) return join(target.dir, subpath)
    if (!this.#entries.has(target.dir)) {
      this.#entries.set(target.dir, (await readJson<{ exports?: Record<string, unknown> }>(join(target.dir, 'package.json')))?.exports)
    }
    const source = sourceTarget(this.#entries.get(target.dir)?.[subpath])
    return source === undefined || !/\.(ts|tsx)$/.test(source) ? undefined : join(target.dir, source)
  }

  /**
   * The first cross-face Context declaration a module reaches, for an importer of `face`: a file of the other face
   * that declares a Context key the importer's face also declares. A module of the importing package (`local`) follows
   * its relative and workspace imports; a module of another package follows only its relative imports. A module under
   * evaluation counts as clean, which ends cycles.
   */
  async conflict(file: string, face: Face, local: boolean): Promise<Conflict | undefined> {
    const key = `${face}\u0000${local ? 'l' : 'p'}\u0000${file}`
    if (this.#memo.has(key)) return this.#memo.get(key)
    this.#memo.set(key, undefined)
    const text = await this.text(file)
    if (text === undefined) return undefined
    const owner = this.ownerOf(file)
    let found: Conflict | undefined
    if (owner !== undefined && fileFace(owner, file) !== face) {
      const clash = contextKeys(file, text).find((name) => this.declared[face].has(name))
      if (clash !== undefined) found = { key: clash, declarer: file }
    }
    for (const specifier of found === undefined ? importSpecifiers(text) : []) {
      const relativeImport = specifier.startsWith('.')
      if (!local && !relativeImport) continue
      const target = await this.resolve(file, specifier)
      if (target === undefined) continue
      found = await this.conflict(target, face, local && relativeImport)
      if (found !== undefined) break
    }
    this.#memo.set(key, found)
    return found
  }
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
  const graph = new FaceGraph(packages)
  for (const item of packages) {
    for (const file of await listTypeScript(join(item.dir, 'src'))) {
      const text = await graph.text(file)
      for (const key of text === undefined ? [] : contextKeys(file, text)) graph.declared[fileFace(item, file)].add(key)
    }
  }
  const violations: string[] = []
  for (const item of packages) {
    for (const kind of ['src', 'tests']) {
      for (const file of await listTypeScript(join(item.dir, kind))) {
        const where = toPosix(relative(root, file))
        if (where.includes('/tests/fixtures/')) continue
        const face = fileFace(item, file)
        const other = face === 'host' ? 'Client' : 'Host'
        for (const specifier of importSpecifiers(await graph.text(file) ?? '')) {
          const target = await graph.resolve(file, specifier)
          const found = target === undefined ? undefined : await graph.conflict(target, face, specifier.startsWith('.'))
          if (found === undefined) continue
          violations.push(`${where}: ${specifier} reaches ${toPosix(relative(root, found.declarer))}, which declares the kernel service `
            + `"${found.key}" for the ${other} face; the ${face === 'host' ? 'Host' : 'Client'} face declares "${found.key}" with its own type`
            + (face === 'host' ? ' (move the code under src/client/ or the test to a *.client.* file)' : ' (import a side-effect-free entry such as ./types instead)'))
        }
      }
    }
  }
  violations.push(...await referenceViolations(root, packages))
  return violations.sort(compareCodeUnits)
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

/**
 * Packages named by the plugin rows (`name: '<package>[/subpath]'`) of a bundle's `gameAgent.bundle.patch` files: the
 * Loader imports each by name when a profile boots, so the bundle itself never does.
 * @param dir - package directory.
 * @param manifest - its manifest.
 * @returns the package names, empty for a package that is not a bundle.
 */
async function bundleRowPackages(dir: string, manifest: ClientManifest): Promise<ReadonlySet<string>> {
  const declared = (manifest.gameAgent as { readonly bundle?: { readonly patch?: unknown } } | undefined)?.bundle?.patch
  const patches = typeof declared === 'string' ? [declared] : Array.isArray(declared) ? declared.filter((patch): patch is string => typeof patch === 'string') : []
  const names = new Set<string>()
  for (const patch of patches) {
    for (const line of (await readFile(join(dir, patch), 'utf8').catch(() => '')).split('\n')) {
      const match = /^\s*(?:-\s+)?name:\s*['"]?([^'"\s#]+)/.exec(line)
      if (match?.[1] !== undefined && !match[1].startsWith('.')) names.add(packageNameOf(match[1]))
    }
  }
  return names
}

/**
 * Workspace packages that the Host face of a Dual package imports: its sources outside `src/client/`.
 * @param item - the Dual package.
 * @returns imported package names.
 */
async function hostImportedPackages(item: FacePackage): Promise<ReadonlySet<string>> {
  const names = new Set<string>()
  for (const file of await listTypeScript(join(item.dir, 'src'))) {
    if (fileFace(item, file) !== 'host') continue
    for (const specifier of importSpecifiers(await readFile(file, 'utf8'))) {
      if (!specifier.startsWith('.') && !specifier.startsWith('node:')) names.add(packageNameOf(specifier))
    }
  }
  return names
}

/**
 * Whether a manifest exports at least one importable module: an entry other than `./package.json` and wildcard file
 * patterns such as `./dist/*`.
 */
function exportsModule(manifest: ClientManifest): boolean {
  return Object.keys(manifest.exports ?? {}).some((subpath) => subpath !== './package.json' && !subpath.includes('*'))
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
      const loadedByName = await bundleRowPackages(entry.item.dir, entry.manifest)
      const importedByHost = entry.item.shape === 'dual' ? await hostImportedPackages(entry.item) : undefined
      for (const section of RUNTIME_SECTIONS) {
        for (const name of Object.keys(entry.manifest[section] ?? {})) {
          const target = byName.get(name)
          if (target?.item.shape !== 'client') continue
          if (target.platform === 'node' && hasBinCommand(target.manifest)) continue
          // A bundle loads the packages its patch rows name at boot; it never imports them.
          if (loadedByName.has(name)) continue
          // A package that exports no module, only files such as a built front end, cannot be imported.
          if (!exportsModule(target.manifest)) continue
          // A Dual package installs Client packages for its own Client face; only an import from its Host face crosses.
          if (importedByHost !== undefined && !importedByHost.has(name)) continue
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
