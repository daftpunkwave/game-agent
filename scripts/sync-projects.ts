/**
 * Responsibilities: Keep the TypeScript project graph in step with the package graph: every workspace package and
 * application is a composite project that compiles `src` to `lib`, references exactly the workspace packages it
 * depends on, and is referenced by the aggregate of its compiler face.
 * Contracts: Without arguments, rewrites the project files of each `packages/<group>/<name>` and `apps/<name>` and
 * the three root files, keeping any extra compiler options a project already sets. With `--check`, writes nothing,
 * prints every difference, and exits with code 1 when one exists. There are two compiler faces, Host and Client,
 * because both merge services into the kernel `Context` under the same keys with different types, so one program
 * cannot see both. A package is one of three shapes:
 * - Host: everything outside the Client shapes; one `tsconfig.json` over `tsconfig.base.json`.
 * - Client: a package in the `client` group with no Host entry (`src/index.ts` absent, or every source file under
 *   `src/client/`), or one whose sources import the `./client` entry of a Dual package; one `tsconfig.json` over
 *   `tsconfig.base.client.json`. A Client package whose manifest declares `gameAgent.client.platform: "node"` runs
 *   under Node.js instead of a browser, and its `tsconfig.json` extends `tsconfig.base.client-node.json` (the Client
 *   base plus Node.js types) instead; it is still a Client package, never Dual.
 * - Dual: a package with both `src/client/` and Host sources; `tsconfig.json` is a file-less solution that references
 *   `tsconfig.host.json` (all of `src` except `src/client/`) and `tsconfig.client.json` (`src/client/` plus the
 *   files outside it that `src/client/` reaches through relative imports). The Host face emits to `lib/`, the Client
 *   face to `lib/client-face/`, so the two never write the same file in one `tsc -b`.
 * The root `tsconfig.json` is a file-less solution over `tsconfig.host.json` (Host and Dual Host projects, plus the
 * Host tests, `scripts/`, `vitest.config.ts`, and `vitest.e2e.config.ts`) and `tsconfig.client.json` (Client and Dual
 * Client projects, plus every `*.client.*` test file).
 * Constraints: References come from `dependencies`, `peerDependencies`, and the `devDependencies` that source
 * files import (type-only augmentation imports); other `devDependencies` serve tests, which the root aggregates
 * type-check, and would otherwise create reference cycles. A reference from a Client project into a Dual package
 * targets its `tsconfig.client.json`, from a Host project its `tsconfig.host.json`; a Client project referencing a
 * Host package that is not Dual references it as-is (shared leaves such as the kernel). Output is deterministic.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import ts from 'typescript'
import { compareCodeUnits } from '../packages/kernel/kit/src/order.ts'

type Shape = 'host' | 'client' | 'dual'

interface Project {
  readonly name: string
  readonly dir: string
  readonly shape: Shape
  /** Client packages that declare `gameAgent.client.platform: "node"`: compiled with Node.js types. */
  readonly nodeHosted: boolean
  readonly workspaceDependencies: readonly string[]
  /** Dual packages: files outside `src/client/` that the Client face reaches, relative to the package. */
  readonly sharedClientFiles: readonly string[]
}

interface ProjectConfig {
  extends?: string
  compilerOptions?: Record<string, unknown>
  include?: string[]
  exclude?: string[]
  files?: string[]
  references?: { path: string }[]
  [key: string]: unknown
}

interface Manifest {
  name?: string
  dependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  gameAgent?: { client?: { platform?: unknown } }
}

/** Compiler options this script owns in package projects; other options are kept as they are. */
const MANAGED_OPTIONS = ['rootDir', 'outDir', 'tsBuildInfoFile', 'composite', 'noEmit', 'declaration', 'emitDeclarationOnly', 'declarationMap']

/** Output directory of a Dual package's Client face, below the package root. */
export const CLIENT_FACE_OUT_DIR = 'lib/client-face'

const TEST_GLOBS = ['packages/*/*/tests/**/*', 'apps/*/tests/**/*']
const CLIENT_TEST_GLOBS = ['packages/*/*/tests/**/*.client.*', 'apps/*/tests/**/*.client.*']
const HOST_ONLY_INCLUDE = ['scripts/**/*', 'vitest.config.ts', 'vitest.e2e.config.ts']
/**
 * Test inputs that are self-contained TypeScript workspaces with their own tsconfig files and ambient module
 * declarations; the tests compile them, and the aggregates must not merge their declarations into their own.
 */
const FIXTURE_EXCLUDE = ['packages/typert/generator/tests/fixtures/**']
const AGGREGATE_OPTIONS = { composite: false, noEmit: true, rewriteRelativeImportExtensions: false }

const root = process.cwd()
const toPosix = (path: string): string => path.replaceAll('\\', '/')

async function listDirectories(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort(compareCodeUnits)
  } catch {
    return []
  }
}

async function readJson<T>(path: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T
  } catch {
    return undefined
  }
}

/** TypeScript source files below `dir`, as package-relative POSIX paths sorted by code unit. */
async function sourceFiles(packageDir: string, dir: string): Promise<string[]> {
  const entries = await readdir(join(packageDir, dir), { withFileTypes: true, recursive: true }).catch(() => [])
  return entries
    .filter((entry) => entry.isFile() && /\.(ts|tsx|mts|cts)$/.test(entry.name))
    .map((entry) => toPosix(relative(packageDir, join(entry.parentPath, entry.name))))
    .sort(compareCodeUnits)
}

/**
 * Files outside `src/client/` that the Client face of a package reaches through relative imports, transitively.
 * @param packageDir - package root.
 * @returns package-relative POSIX paths, sorted.
 */
async function clientClosure(packageDir: string): Promise<string[]> {
  const pending = await sourceFiles(packageDir, 'src/client')
  const seen = new Set(pending)
  const shared = new Set<string>()
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    const text = await readFile(join(packageDir, file), 'utf8').catch(() => '')
    for (const { fileName: specifier } of ts.preProcessFile(text, true, true).importedFiles) {
      if (!specifier.startsWith('.') || !/\.(ts|tsx)$/.test(specifier)) continue
      const target = toPosix(relative(packageDir, resolve(packageDir, dirname(file), specifier)))
      if (seen.has(target)) continue
      seen.add(target)
      pending.push(target)
      if (!target.startsWith('src/client/')) shared.add(target)
    }
  }
  return [...shared].sort(compareCodeUnits)
}

/** Package names whose `./client` entry the TypeScript files under a directory import. */
async function importedClientEntries(dir: string): Promise<Set<string>> {
  const found = new Set<string>()
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(ts|tsx|mts|cts)$/.test(entry.name)) continue
    const text = await readFile(join(entry.parentPath, entry.name), 'utf8')
    for (const match of text.matchAll(/['"](@game-agent\/[a-z0-9-]+)\/client['"]/g)) if (match[1] !== undefined) found.add(match[1])
  }
  return found
}

/**
 * Layout-only compiler face, before the rule that follows imports:
 * 1. `src/client/` beside a Host entry (`src/index.ts`) that declares a Host plugin: Dual.
 * 2. `src/client/` and no Host plugin entry: Client. A `client`-group types package whose `src/index.ts` only
 *    re-exports types and registers nothing is browser code with a placeholder Host entry.
 * 3. A `client`-group package with no `src/client/` and no Host plugin in `src/index.ts`, such as a store or a
 *    component library: Client.
 * 4. Everything else: Host, unless {@link collectProjects} finds that its sources import the `./client` entry of a
 *    Dual package (a Client test double, for example), which only a Client program can see.
 */
async function layoutShape(dir: string, group: string | undefined): Promise<Shape> {
  const all = await sourceFiles(dir, 'src')
  const clientFiles = all.filter((file) => file.startsWith('src/client/'))
  const hostPlugin = all.includes('src/index.ts') && await declaresHostPlugin(join(dir, 'src/index.ts'))
  if (clientFiles.length > 0) return hostPlugin || group !== 'client' && all.includes('src/index.ts') ? 'dual' : 'client'
  if (all.length === 0) return 'host'
  if (group === 'client' && !hostPlugin) return 'client'
  return 'host'
}

/**
 * Whether an entry file declares a Host plugin with behavior: a function plugin whose `apply` has a body, a
 * default-exported service (`export default <Name>` or `export default class`), or a Node built-in import. An empty
 * `export function apply(): void {}` is a placeholder and does not count.
 */
async function declaresHostPlugin(entry: string): Promise<boolean> {
  const text = await readFile(entry, 'utf8').catch(() => '')
  const behavingApply = /^export\s+(async\s+)?function\s+apply\b/m.test(text) && !/^export\s+function\s+apply\(\)\s*:\s*void\s*\{\s*\}/m.test(text)
  return behavingApply || /^export\s+default\s+(?:class\b|[A-Z]\w*\s*$)/m.test(text) || /['"]node:[a-z_/]+['"]/.test(text)
}

/** Whether a manifest declares a Client package that runs under Node.js (`gameAgent.client.platform: "node"`). */
function isNodeHostedClient(manifest: Manifest): boolean {
  return manifest.gameAgent?.client?.platform === 'node'
}

async function collectProjects(): Promise<Project[]> {
  const located: { dir: string; group: string | undefined }[] = []
  for (const group of await listDirectories(join(root, 'packages'))) {
    for (const name of await listDirectories(join(root, 'packages', group))) located.push({ dir: join(root, 'packages', group, name), group })
  }
  for (const name of await listDirectories(join(root, 'apps'))) located.push({ dir: join(root, 'apps', name), group: undefined })
  const manifests: { dir: string; group: string | undefined; manifest: Manifest }[] = []
  for (const { dir, group } of located) {
    const manifest = await readJson<Manifest>(join(dir, 'package.json'))
    if (manifest?.name !== undefined) manifests.push({ dir, group, manifest })
  }
  const names = new Set(manifests.map(({ manifest }) => manifest.name))
  const layouts = new Map<string, Shape>()
  // The declaration decides the shape of a Node-hosted Client package: its Node built-in imports would otherwise read
  // as a Host plugin entry. `check:boundaries` verifies that the declaration fits the package's group and layout.
  for (const { dir, group, manifest } of manifests) {
    layouts.set(manifest.name as string, isNodeHostedClient(manifest) ? 'client' : await layoutShape(dir, group))
  }
  const projects: Project[] = []
  for (const { dir, manifest } of manifests) {
    const sourceImports = await importedPackages(join(dir, 'src'))
    const devFromSource = Object.keys(manifest.devDependencies ?? {}).filter((dependency) => sourceImports.has(dependency))
    let shape = layouts.get(manifest.name as string) as Shape
    if (shape === 'host' && [...await importedClientEntries(join(dir, 'src'))].some((name) => layouts.get(name) === 'dual')) shape = 'client'
    projects.push({
      name: manifest.name as string,
      dir,
      shape,
      nodeHosted: isNodeHostedClient(manifest),
      workspaceDependencies: [...new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {}), ...devFromSource])]
        .filter((dependency) => names.has(dependency) && dependency !== manifest.name)
        .sort(compareCodeUnits),
      sharedClientFiles: shape === 'dual' ? await clientClosure(dir) : [],
    })
  }
  return projects
}

const IMPORT_SPECIFIER = /(?:from\s+|import\(\s*|^\s*import\s+)['"](@game-agent\/[a-z0-9-]+)/gm

/** Workspace package names imported by the TypeScript files under a directory. */
async function importedPackages(dir: string): Promise<Set<string>> {
  const found = new Set<string>()
  const entries = await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(ts|tsx|mts|cts)$/.test(entry.name)) continue
    const text = await readFile(join(entry.parentPath, entry.name), 'utf8')
    for (const match of text.matchAll(IMPORT_SPECIFIER)) if (match[1] !== undefined) found.add(match[1])
  }
  return found
}

function stringify(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

/** Path from `fromDir` to the project file a `face` project references for `target`. */
function referencePath(fromDir: string, target: Project, face: 'host' | 'client'): string {
  const path = toPosix(relative(fromDir, target.dir))
  return target.shape === 'dual' ? `${path}/tsconfig.${face}.json` : path
}

function keptOptions(existing: ProjectConfig | undefined): Record<string, unknown> {
  return Object.fromEntries(Object.entries(existing?.compilerOptions ?? {}).filter(([key]) => !MANAGED_OPTIONS.includes(key)))
}

function references(project: Project, byName: ReadonlyMap<string, Project>, face: 'host' | 'client'): { path: string }[] {
  return project.workspaceDependencies.map((dependency) => ({ path: referencePath(project.dir, byName.get(dependency) as Project, face) }))
}

/**
 * The project files of one package, keyed by absolute path. Extra compiler options a package keeps survive a change
 * of shape: a package becoming Dual carries the options of its single `tsconfig.json` into both face files, and a
 * Dual package becoming single keeps the options its two face files share.
 */
function packageConfigs(project: Project, byName: ReadonlyMap<string, Project>, existing: ReadonlyMap<string, ProjectConfig | undefined>): Map<string, ProjectConfig> {
  const base = (file: string): string => toPosix(relative(project.dir, join(root, file)))
  const configs = new Map<string, ProjectConfig>()
  const main = join(project.dir, 'tsconfig.json')
  const hostPath = join(project.dir, 'tsconfig.host.json')
  const clientPath = join(project.dir, 'tsconfig.client.json')
  const wasDual = existing.get(hostPath) !== undefined && existing.get(clientPath) !== undefined
  if (project.shape !== 'dual') {
    const face = project.shape === 'client' ? 'client' : 'host'
    const kept = wasDual ? sharedOptions(keptOptions(existing.get(hostPath)), keptOptions(existing.get(clientPath))) : keptOptions(existing.get(main))
    const baseFile = face === 'host' ? 'tsconfig.base.json' : project.nodeHosted ? 'tsconfig.base.client-node.json' : 'tsconfig.base.client.json'
    configs.set(main, {
      extends: base(baseFile),
      compilerOptions: { rootDir: 'src', outDir: 'lib', tsBuildInfoFile: 'lib/tsconfig.tsbuildinfo', ...kept },
      include: ['src'],
      references: references(project, byName, face),
    })
    return configs
  }
  const carried = wasDual ? undefined : keptOptions(existing.get(main))
  configs.set(main, { files: [], references: [{ path: './tsconfig.host.json' }, { path: './tsconfig.client.json' }] })
  configs.set(hostPath, {
    extends: base('tsconfig.base.json'),
    compilerOptions: { rootDir: 'src', outDir: 'lib', tsBuildInfoFile: 'lib/tsconfig.host.tsbuildinfo', ...carried ?? keptOptions(existing.get(hostPath)) },
    include: ['src'],
    exclude: ['src/client'],
    references: references(project, byName, 'host'),
  })
  configs.set(clientPath, {
    extends: base('tsconfig.base.client.json'),
    compilerOptions: {
      rootDir: 'src',
      outDir: CLIENT_FACE_OUT_DIR,
      tsBuildInfoFile: 'lib/tsconfig.client.tsbuildinfo',
      ...carried ?? keptOptions(existing.get(clientPath)),
    },
    include: ['src/client', ...project.sharedClientFiles],
    references: references(project, byName, 'client'),
  })
  return configs
}

/** Options with the same value in both face files: the ones a package returning to one face keeps. */
function sharedOptions(host: Record<string, unknown>, client: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(host).filter(([key, value]) => JSON.stringify(client[key]) === JSON.stringify(value)))
}

/**
 * The root solution: no files of its own, so the two faces never meet in one program. It extends the Host base so
 * tools that read the root config for compiler options (tsx through `TSX_TSCONFIG_PATH`, which needs the
 * `@game-agent/source` export condition) still get them.
 */
function solutionConfig(): ProjectConfig {
  return { extends: './tsconfig.base.json', files: [], references: [{ path: './tsconfig.host.json' }, { path: './tsconfig.client.json' }] }
}

function hostAggregate(projects: readonly Project[]): ProjectConfig {
  return {
    extends: './tsconfig.base.json',
    compilerOptions: AGGREGATE_OPTIONS,
    include: [...TEST_GLOBS, ...HOST_ONLY_INCLUDE],
    exclude: [...CLIENT_TEST_GLOBS, ...FIXTURE_EXCLUDE],
    references: projects
      .filter((project) => project.shape !== 'client')
      .map((project) => ({ path: referencePath(root, project, 'host').replace(/^(?!\.)/, './') })),
  }
}

function clientAggregate(projects: readonly Project[]): ProjectConfig {
  return {
    extends: './tsconfig.base.client.json',
    compilerOptions: { ...AGGREGATE_OPTIONS, types: ['node'] },
    include: CLIENT_TEST_GLOBS,
    exclude: FIXTURE_EXCLUDE,
    references: projects
      .filter((project) => project.shape !== 'host')
      .map((project) => ({ path: referencePath(root, project, 'client').replace(/^(?!\.)/, './') })),
  }
}

async function main(): Promise<number> {
  const check = process.argv.includes('--check')
  const projects = await collectProjects()
  const byName = new Map(projects.map((project) => [project.name, project]))
  const expected = new Map<string, string>()
  const stale: string[] = []
  for (const project of projects) {
    const existing = new Map<string, ProjectConfig | undefined>()
    for (const file of ['tsconfig.json', 'tsconfig.host.json', 'tsconfig.client.json']) {
      existing.set(join(project.dir, file), await readJson<ProjectConfig>(join(project.dir, file)))
    }
    const configs = packageConfigs(project, byName, existing)
    for (const [path, config] of configs) expected.set(path, stringify(config))
    // A package that stopped being Dual must not keep face files that no aggregate references.
    for (const [path, config] of existing) if (config !== undefined && !configs.has(path)) stale.push(path)
  }
  expected.set(join(root, 'tsconfig.json'), stringify(solutionConfig()))
  expected.set(join(root, 'tsconfig.host.json'), stringify(hostAggregate(projects)))
  expected.set(join(root, 'tsconfig.client.json'), stringify(clientAggregate(projects)))

  const differences: string[] = stale.map((path) => `${toPosix(relative(root, path))}: no longer used; delete it`)
  for (const [path, content] of expected) {
    const current = await readFile(path, 'utf8').catch(() => undefined)
    if (current?.replaceAll('\r\n', '\n') === content) continue
    differences.push(`${toPosix(relative(root, path))}: out of date; run \`pnpm sync:projects\``)
    if (!check) await writeFile(path, content)
  }
  if (check) {
    for (const line of differences) process.stdout.write(`${line}\n`)
    process.stdout.write(`check:projects checked ${expected.size} project files, ${differences.length} out of date\n`)
    return differences.length === 0 ? 0 : 1
  }
  for (const path of stale) process.stdout.write(`${toPosix(relative(root, path))}: no longer used; delete it\n`)
  process.stdout.write(`sync:projects updated ${differences.length - stale.length} of ${expected.size} project files\n`)
  return stale.length === 0 ? 0 : 1
}

process.exitCode = await main()
