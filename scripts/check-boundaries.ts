/**
 * Responsibilities: Enforce package boundaries: declared dependencies, runtime declarations that source files use, imports only through declared package entries, an acyclic package graph, layer rules for the game protocol and agent runtime packages, no Node I/O modules in cognition packages, isolation of third-party SDKs, separation of the Host and Client compiler faces, and the `gameAgent.client` declaration rules for browser and Node-hosted Client packages (both in `scripts/compiler-faces.ts`).
 * Contracts: Scans `packages/<group>/<name>` and `apps/<name>`; prints every violation and exits with code 1 when any exists.
 * Constraints: TypeScript syntax analysis of literal module references; run with `node scripts/check-boundaries.ts` from the repository root.
 * A bundle package (`gameAgent.bundle` in its manifest) uses the packages its patch rows name, and a dependency on a
 * bundle counts as used: profiles load bundles and their plugins by name, not through imports.
 * Service use is matched by property and string names, so a name shared with an unrelated property can keep a peer that
 * is not needed; it never rejects a peer that is. `devDependencies` are not checked for use: they also satisfy the peers
 * of test kits, which their names alone cannot show.
 */
import { readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { clientDeclarationViolations, faceViolations } from './compiler-faces.ts'
import { collectModuleReferences } from './check/static/module-references.ts'

/** Manifest sections whose entries ship with the package and must be used by its source files. */
const RUNTIME_SECTIONS = ['dependencies', 'optionalDependencies', 'peerDependencies'] as const
type RuntimeSection = (typeof RUNTIME_SECTIONS)[number]

interface WorkspacePackage {
  readonly name: string
  readonly group: string
  readonly dir: string
  /** Runtime declarations and the manifest section that holds each one. */
  readonly runtimeDeclarations: ReadonlyMap<string, RuntimeSection>
  /** Kernel services the package adds to `Context` (for example `systemPrompt`). */
  readonly services: ReadonlySet<string>
  readonly dependencies: ReadonlySet<string>
  readonly devDependencies: ReadonlySet<string>
  /** Subpaths declared in `exports`, such as `./types`; `./src/*` is not a public entry. */
  readonly entries: ReadonlySet<string>
  /** Whether `exports` maps `./src/*` for the source condition, which lets tests reach individual modules. */
  readonly exposesSource: boolean
  /** Whether `exports` declares the generated `./typert` or `./remote` entries. */
  readonly publishesTypert: boolean
  /** Whether the manifest declares `gameAgent.bundle`: a profile layer that is installed by name and has no import surface. */
  readonly isBundle: boolean
  /** Packages named by the plugin rows of the bundle's patch files; a bundle uses them by loading them at boot. */
  readonly bundleUses: ReadonlySet<string>
  /** Node-hosted Client commands are resolved as process metadata, never imported into Host code. */
  readonly isNodeCommand: boolean
}

/**
 * Package groups each layered package may import at runtime (tests may use any declared dependency). The layer
 * rules apply to the game protocol and agent runtime packages in LAYERED_PACKAGES; capability packages (storage,
 * sessions, models, tools, and the like) are constrained by declared dependencies and the acyclic graph.
 */
const ALLOWED_GROUPS: Readonly<Record<string, readonly string[]>> = {
  kernel: ['kernel'],
  util: ['kernel', 'util'],
  protocol: ['kernel', 'util', 'protocol', 'telemetry'],
  telemetry: ['kernel', 'util', 'protocol'],
  behavior: ['kernel', 'util', 'protocol'],
  core: ['kernel', 'util', 'protocol', 'telemetry', 'behavior', 'core'],
  llm: ['kernel', 'util', 'protocol', 'core'],
  transport: ['kernel', 'util', 'protocol'],
  fleet: ['kernel', 'util', 'protocol', 'behavior'],
  boot: ['kernel', 'util', 'protocol', 'telemetry', 'behavior', 'core'],
  apps: ['kernel', 'util', 'protocol', 'telemetry', 'behavior', 'core', 'llm', 'transport', 'fleet', 'boot'],
}

/** Packages that follow the group layer rules in ALLOWED_GROUPS. */
const LAYERED_PACKAGES = new Set([
  '@game-agent/agent-runtime',
  '@game-agent/app',
  '@game-agent/behavior-tree',
  '@game-agent/cli',
  '@game-agent/contracts',
  '@game-agent/decision',
  '@game-agent/fleet',
  '@game-agent/gateway',
  '@game-agent/inbox',
  '@game-agent/intent-ledger',
  '@game-agent/mcp-game-server',
  '@game-agent/model-openai-compatible',
  '@game-agent/ports',
  '@game-agent/simulated-game',
  '@game-agent/trace',
  '@game-agent/transport-mcp',
  '@game-agent/transport-simulated',
])

/** Third-party packages confined to specific groups. */
const CONFINED_IMPORTS: readonly { readonly prefix: string; readonly groups: readonly string[] }[] = [
  { prefix: '@modelcontextprotocol/', groups: ['transport', 'mcp'] },
]

/**
 * Cognition packages decide what an agent does; they reach files, processes, and the network only through
 * gateways and injected ports, so they must not import Node I/O modules or socket libraries directly.
 */
const COGNITION_PACKAGES = new Set(['@game-agent/behavior-tree', '@game-agent/decision', '@game-agent/agent-runtime'])
const COGNITION_FORBIDDEN = ['node:net', 'node:http', 'node:https', 'node:child_process', 'node:fs', 'node:fs/promises', 'ws']

/** Kernel `Context` augmentations, whose fields name the services a package provides. */
const CONTEXT_AUGMENTATION_PATTERN = /declare\s+module\s+['"]@game-agent\/kernel['"]\s*\{\s*(?:export\s+)?interface\s+Context\s*\{([\s\S]*?)\n\s*\}/g
const SERVICE_FIELD_PATTERN = /^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*:/gm

/**
 * The plugin modules that the rows of one patch file name, read line by line: `name: '<package>[/subpath]'`,
 * optionally as the first key of a list item, quoted or bare.
 * @param text - patch file contents.
 * @returns the module specifiers in file order.
 */
function patchRowNames(text: string): string[] {
  const names: string[] = []
  for (const line of text.split('\n')) {
    let field = line.trim()
    if (field.startsWith('- ')) field = field.slice(2).trimStart()
    if (!field.startsWith('name:')) continue
    const value = field.slice('name:'.length).trim()
    const quote = value[0]
    const unquoted = quote === '\'' || quote === '"' ? value.slice(1, value.indexOf(quote, 1)) : value
    if (unquoted !== '') names.push(unquoted)
  }
  return names
}

/**
 * Run-time imports of the modules that `pnpm build` generates for a package exporting `./typert` or `./remote`
 * (see scripts/generate-typert.ts). The generated code ships with the package, so these count as source uses.
 */
const TYPERT_ARTIFACT_IMPORTS = ['zod', '@game-agent/typert-protocol'] as const

/**
 * Test inputs that are self-contained TypeScript workspaces with their own package names; their imports name
 * packages of that workspace, not dependencies of the package under test. The tests of the owning package also
 * write source text importing those names into copies of the workspace, so the scope is exempt there as well.
 */
const SELF_CONTAINED_FIXTURES: readonly { readonly dir: string; readonly scope: string }[] = [
  { dir: 'packages/typert/generator/tests/fixtures', scope: '@fixture/' },
]

const EXTERNAL_RESOLUTION_FIXTURE_TESTS = new Set([
  'packages/boot/app-boot/tests/profile-resolution.spec.ts',
  'packages/boot/app-boot/tests/profile-resolution-service.spec.ts',
  'packages/boot/app-boot/tests/profile.spec.ts',
  'packages/boot/hmr/tests/package-manifest.spec.ts',
  'apps/cli/tests/resolved-profile-boot.spec.ts',
])

const SOURCE_LAUNCH_TOOLING: ReadonlyMap<string, readonly string[]> = new Map([
  ['packages/sandbox/sandbox-local/src/index.ts', ['tsx/esm/api']],
  ['packages/sdk/client/src/launch.ts', ['tsx/esm']],
  ['packages/session/session-persistence-jsonl/src/migration-verifier.ts', ['tsx/esm/api', 'tsx/cjs/api']],
  ['packages/subprocess/subprocess-local/src/runner-launch.ts', ['tsx/esm']],
  ['apps/cli/src/commands/attach.ts', ['tsx/esm']],
])

const SOURCE_LAUNCH_ENTRIES: ReadonlyMap<string, readonly string[]> = new Map([
  ['packages/sandbox/sandbox-local/src/index.ts', ['@game-agent/sandbox-windows-acl/src/runner.ts']],
])

/** Whether source text reaches a kernel service by property access or by name, as in an `inject` list. */
function usesService(text: string, service: string): boolean {
  return new RegExp(`\\.${service}\\b|['"]${service}['"]`).test(text)
}

async function listDirectories(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

async function listTypeScript(path: string): Promise<string[]> {
  const result: string[] = []
  for (const entry of await readdir(path, { withFileTypes: true }).catch(() => [])) {
    const full = join(path, entry.name)
    if (entry.isDirectory() && entry.name !== 'node_modules') result.push(...(await listTypeScript(full)))
    else if (entry.isFile() && /\.(ts|tsx|mts|cts)$/.test(entry.name) && !/\.d\.(ts|mts|cts)$/.test(entry.name)) result.push(full)
  }
  return result
}

async function loadPackage(dir: string, group: string): Promise<WorkspacePackage> {
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as {
    name: string
    devDependencies?: Record<string, string>
    exports?: unknown
    bin?: Record<string, unknown>
    gameAgent?: { bundle?: { patch?: string | string[] }; client?: { platform?: unknown } }
  } & Partial<Record<RuntimeSection, Record<string, string>>>
  const exportsField = manifest.exports
  const entries = typeof exportsField === 'object' && exportsField !== null && Object.keys(exportsField).every((key) => key.startsWith('.'))
    ? Object.keys(exportsField).filter((key) => key !== './src/*')
    : ['.']
  const runtimeDeclarations = new Map<string, RuntimeSection>()
  for (const section of RUNTIME_SECTIONS) for (const name of Object.keys(manifest[section] ?? {})) runtimeDeclarations.set(name, section)
  const services = new Set<string>()
  for (const file of await listTypeScript(join(dir, 'src'))) {
    for (const block of (await readFile(file, 'utf8')).matchAll(CONTEXT_AUGMENTATION_PATTERN)) {
      for (const field of (block[1] ?? '').matchAll(SERVICE_FIELD_PATTERN)) if (field[1] !== undefined) services.add(field[1])
    }
  }
  const bundlePatches = manifest.gameAgent?.bundle?.patch
  const bundleUses = new Set<string>()
  for (const patch of typeof bundlePatches === 'string' ? [bundlePatches] : bundlePatches ?? []) {
    for (const name of patchRowNames(await readFile(join(dir, patch), 'utf8'))) bundleUses.add(packageNameOf(name))
  }
  return {
    entries: new Set(entries),
    exposesSource: typeof exportsField === 'object' && exportsField !== null && Object.hasOwn(exportsField, './src/*'),
    publishesTypert: entries.includes('./typert') || entries.includes('./remote'),
    isBundle: bundlePatches !== undefined,
    bundleUses,
    isNodeCommand: group === 'client' && manifest.gameAgent?.client?.platform === 'node'
      && typeof manifest.bin === 'object' && manifest.bin !== null && Object.keys(manifest.bin).length > 0,
    name: manifest.name,
    group,
    dir,
    runtimeDeclarations,
    services,
    dependencies: new Set(runtimeDeclarations.keys()),
    devDependencies: new Set(Object.keys(manifest.devDependencies ?? {})),
  }
}

function packageNameOf(specifier: string): string {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier)
}

function findCycle(packages: readonly WorkspacePackage[]): string[] | undefined {
  const byName = new Map(packages.map((item) => [item.name, item]))
  const state = new Map<string, 'visiting' | 'done'>()
  const stack: string[] = []
  const visit = (name: string): string[] | undefined => {
    if (state.get(name) === 'done') return undefined
    if (state.get(name) === 'visiting') return [...stack.slice(stack.indexOf(name)), name]
    state.set(name, 'visiting')
    stack.push(name)
    for (const dependency of byName.get(name)?.dependencies ?? []) {
      if (!byName.has(dependency)) continue
      const cycle = visit(dependency)
      if (cycle !== undefined) return cycle
    }
    stack.pop()
    state.set(name, 'done')
    return undefined
  }
  for (const item of packages) {
    const cycle = visit(item.name)
    if (cycle !== undefined) return cycle
  }
  return undefined
}

async function main(): Promise<number> {
  const root = process.cwd()
  const packages: WorkspacePackage[] = []
  for (const group of await listDirectories(join(root, 'packages'))) {
    for (const name of await listDirectories(join(root, 'packages', group))) packages.push(await loadPackage(join(root, 'packages', group, name), group))
  }
  for (const name of await listDirectories(join(root, 'apps'))) packages.push(await loadPackage(join(root, 'apps', name), 'apps'))
  const workspace = new Map(packages.map((item) => [item.name, item]))
  const rootManifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { devDependencies?: Record<string, string> }
  const rootDevDependencies = new Set(Object.keys(rootManifest.devDependencies ?? {}))

  const violations: string[] = []
  for (const item of packages) {
    /** Packages that source files or the generated Typert modules import, resolve, or augment. */
    const sourceUses = new Set<string>([...item.publishesTypert ? TYPERT_ARTIFACT_IMPORTS : [], ...item.bundleUses])
    let sourceText = ''
    for (const kind of ['src', 'tests'] as const) {
      for (const file of await listTypeScript(join(item.dir, kind))) {
        const text = await readFile(file, 'utf8')
        const where = relative(root, file).replaceAll('\\', '/')
        if (SELF_CONTAINED_FIXTURES.some((fixture) => where.startsWith(`${fixture.dir}/`))) continue
        const fixtureScopes = SELF_CONTAINED_FIXTURES
          .filter((fixture) => kind === 'tests' && where.startsWith(fixture.dir.slice(0, fixture.dir.lastIndexOf('/fixtures') + 1)))
          .map((fixture) => fixture.scope)
        const references = collectModuleReferences(text, file)
        if (kind === 'src') {
          sourceText += `\n${text}`
          for (const reference of references) sourceUses.add(packageNameOf(reference.specifier))
        }
        for (const { specifier, typeOnly, kind: referenceKind, externalParent } of references) {
          if (referenceKind === 'augmentation') continue
          // Relative paths and URL-scheme specifiers (for example virtual modules a test registers) are not packages.
          if (specifier.startsWith('.') || /^[a-z][a-z0-9+.-]*:/.test(specifier) && !specifier.startsWith('node:') || specifier.startsWith('node:') && !COGNITION_FORBIDDEN.includes(specifier)) continue
          const name = packageNameOf(specifier)
          if (kind === 'src' && COGNITION_PACKAGES.has(item.name) && COGNITION_FORBIDDEN.includes(specifier)) {
            violations.push(`${where}: ${item.name} is a cognition package and must not import ${specifier}`)
            continue
          }
          // Tests may use the repository-wide test tooling declared in the root devDependencies.
          if (specifier.startsWith('node:') || kind === 'tests' && rootDevDependencies.has(name)) continue
          if (fixtureScopes.some((scope) => specifier.startsWith(scope))) continue
          if (kind === 'tests' && externalParent === true && EXTERNAL_RESOLUTION_FIXTURE_TESTS.has(where)) continue
          if (kind === 'src' && referenceKind === 'resolve' && rootDevDependencies.has(name) && SOURCE_LAUNCH_TOOLING.get(where)?.includes(specifier)) continue
          if (name === item.name && referenceKind !== 'resolve') {
            // Generated self entries only exist under lib; source imports of ordinary self entries remain relative.
            const generatedEntry = specifier === `${name}/typert` || specifier === `${name}/remote`
            if (kind !== 'tests' && !(generatedEntry && item.publishesTypert)) violations.push(`${where}: import files of the same package relatively, not as ${specifier}`)
            continue
          }
          const typesName = `@types/${name.startsWith('@') ? name.slice(1).replace('/', '__') : name}`
          const declared = name === item.name || item.dependencies.has(name)
            || ((kind === 'tests' || typeOnly) && (item.devDependencies.has(name) || item.devDependencies.has(typesName)))
            || (kind === 'tests' && typeOnly && rootDevDependencies.has(typesName))
          if (!declared) violations.push(`${where}: ${name} is imported but not declared in ${kind === 'src' ? 'dependencies' : 'dependencies or devDependencies'}`)
          const target = workspace.get(name)
          const subpath = `.${specifier.slice(name.length)}`
          const testSourceImport = (kind === 'tests' || item.group === 'test-support') && target?.exposesSource === true && subpath.startsWith('./src/')
          const sourceLaunchResolution = referenceKind === 'resolve' && target?.exposesSource === true
            && target.entries.has('./runner') && SOURCE_LAUNCH_ENTRIES.get(where)?.includes(specifier) === true
          if (target !== undefined && specifier !== name && !target.entries.has(subpath) && !testSourceImport && !sourceLaunchResolution) {
            violations.push(`${where}: ${specifier} is not an entry declared in the exports of ${name}`)
          }
          const targetGroup = target?.group
          const nodeCommandMetadata = item.group === 'apps' && referenceKind === 'resolve'
            && subpath === './package.json' && target?.isNodeCommand === true
          if (kind === 'src' && !nodeCommandMetadata && name !== item.name && LAYERED_PACKAGES.has(item.name) && targetGroup !== undefined && !(ALLOWED_GROUPS[item.group] ?? []).includes(targetGroup)) {
            violations.push(`${where}: ${item.group} packages must not depend on ${targetGroup} package ${name}`)
          }
          for (const confined of CONFINED_IMPORTS) {
            if (kind === 'src' && specifier.startsWith(confined.prefix) && !confined.groups.includes(item.group)) {
              violations.push(`${where}: ${specifier} may only be imported by ${confined.groups.join(', ')} packages`)
            }
          }
        }
      }
    }
    const manifestPath = relative(root, join(item.dir, 'package.json')).replaceAll('\\', '/')
    for (const [name, section] of item.runtimeDeclarations) {
      if (sourceUses.has(name)) continue
      // A peer that provides a kernel service the source uses is a run-time requirement even without an import.
      const target = workspace.get(name)
      // A bundle has no import surface: an installation that boots profiles uses it by installing it by name.
      if (target?.isBundle === true) continue
      if (section === 'peerDependencies' && target !== undefined && [...target.services].some((service) => usesService(sourceText, service))) continue
      violations.push(`${manifestPath}: ${section} declares ${name}, but no source file imports, resolves, augments, or uses a service of it; declare it in devDependencies when only tests use it, otherwise remove it`)
    }
  }
  const cycle = findCycle(packages)
  if (cycle !== undefined) violations.push(`dependency cycle: ${cycle.join(' -> ')}`)
  violations.push(...await faceViolations(root))
  violations.push(...await clientDeclarationViolations(root))

  for (const violation of violations) process.stderr.write(`${violation}\n`)
  process.stdout.write(`check:boundaries scanned ${packages.length} packages, ${violations.length} violation(s)\n`)
  return violations.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = await main()
