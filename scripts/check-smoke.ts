/**
 * Responsibilities: Prove that the compiled workspace runs under Node.js itself, which tests do not cover because
 * the test runner resolves every workspace package to its TypeScript source.
 * Contracts: Requires `pnpm build` first. Imports every runtime entry declared in the `exports` of each
 * `packages/<group>/<name>/package.json` the way Node.js resolves it (the source condition and type entries are
 * ignored), runs every `bin` command a package declares with `--help` in a child process (each must exit with code
 * 0), then runs `apps/cli/lib/main.js help` in a child process. Prints every failure and exits with code 1 when any
 * exists. A browser plugin artifact (a `./client` entry whose file hands its factory to
 * `window.__ModuleLoader__.load`) is evaluated against a stand-in loader instead, which proves it parses and registers
 * exactly one factory under its package name; an entry with only a `browser` target is not a Node entry and is skipped.
 * Constraints: Loading an entry must not need network access; a failure in one entry does not stop the others
 * from being checked; an entry whose compiled file is missing is reported as not built.
 */
import { spawnSync } from 'node:child_process'
import { access, readFile, readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runInNewContext } from 'node:vm'

/** execArgv + ProcessEnv -> plain-Node export conditions | Error. */
export function assertCompiledResolution(execArgv: readonly string[], environment: NodeJS.ProcessEnv): void {
  const injectedEnvironment = Object.entries(environment).find(([name, value]) => /^(?:NODE_OPTIONS|TSX(?:_.*)?|TS_NODE(?:_.*)?)$/i.test(name) && value?.trim())
  if (injectedEnvironment !== undefined) throw new Error(`check:smoke requires plain Node without ${injectedEnvironment[0]}`)
  const injectedFlag = execArgv.find((arg) => /^(?:--(?:conditions|import|loader|experimental-loader|require|experimental-config-file|experimental-default-config-file)(?:=|$)|-(?:C|r))/.test(arg))
  if (injectedFlag !== undefined) throw new Error(`check:smoke requires plain Node without resolution flag ${injectedFlag}`)
}

/** Conditions tried, in order, when an export entry is an object, matching how Node.js resolves for itself. */
const RUNTIME_CONDITIONS = ['node', 'import', 'default'] as const

async function listDirectories(path: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  } catch {
    return []
  }
}

function runtimeTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null) return undefined
  const conditions = value as Record<string, unknown>
  for (const condition of RUNTIME_CONDITIONS) {
    const target = runtimeTarget(conditions[condition])
    if (target !== undefined) return target
  }
  return undefined
}

async function entriesOf(dir: string): Promise<string[]> {
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { exports?: unknown }
  const exportsField = manifest.exports
  const map = typeof exportsField === 'object' && exportsField !== null && Object.keys(exportsField).every((key) => key.startsWith('.'))
    ? (exportsField as Record<string, unknown>)
    : { '.': exportsField }
  const result: string[] = []
  for (const [key, value] of Object.entries(map)) {
    if (key.includes('*') || key === './package.json') continue
    const target = runtimeTarget(value)
    if (target !== undefined && /\.(js|mjs|cjs)$/.test(target)) result.push(join(dir, target))
  }
  return result
}

/** Opening call of every dynamic browser plugin bundle, after leading whitespace (see `packages/client/tsdown.client.ts`). */
const BROWSER_PLUGIN_PREFIX = 'window.__ModuleLoader__.load('

/**
 * Evaluate a browser plugin bundle against a stand-in module loader, without running its factory: the factory needs
 * the page's module table, which only a browser boot provides.
 * @param file - absolute path of the bundle.
 * @param packageName - the package the bundle must register as.
 * @returns undefined when the bundle registered exactly one factory under `packageName`, otherwise the problem.
 */
async function browserPluginProblem(file: string, packageName: string): Promise<string | undefined> {
  const registered: unknown[] = []
  runInNewContext(await readFile(file, 'utf8'), { window: { __ModuleLoader__: { load: (row: unknown) => registered.push(row) } } }, { filename: file })
  const [row] = registered as { id?: unknown; factory?: unknown }[]
  if (registered.length !== 1 || row === undefined) return `registered ${String(registered.length)} factories, expected 1`
  if (row.id !== packageName) return `registered as ${JSON.stringify(row.id)}, expected ${JSON.stringify(packageName)}`
  return typeof row.factory === 'function' ? undefined : 'registered no factory function'
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false)
}

/**
 * The `bin` commands a package declares, as absolute paths of their compiled files. Both npm forms count: a string
 * names one command after the package, and an object maps command names to files. A value of any other type is
 * returned with no file, so the caller reports it instead of skipping it.
 */
async function binsOf(dir: string): Promise<{ command: string; file: string | undefined }[]> {
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { name?: string; bin?: unknown }
  if (manifest.bin === undefined) return []
  if (typeof manifest.bin === 'string') return [{ command: manifest.name ?? manifest.bin, file: join(dir, manifest.bin) }]
  if (manifest.bin === null || typeof manifest.bin !== 'object' || Array.isArray(manifest.bin)) return [{ command: 'bin', file: undefined }]
  return Object.entries(manifest.bin as Record<string, unknown>)
    .map(([command, target]) => ({ command, file: typeof target === 'string' ? join(dir, target) : undefined }))
}

async function main(): Promise<number> {
  try {
    assertCompiledResolution(process.execArgv, process.env)
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
  const root = process.cwd()
  const failures: string[] = []
  let loaded = 0
  let commands = 0
  for (const group of await listDirectories(join(root, 'packages'))) {
    for (const name of await listDirectories(join(root, 'packages', group))) {
      for (const { command, file } of await binsOf(join(root, 'packages', group, name))) {
        if (file === undefined) {
          failures.push(`packages/${group}/${name}/package.json: bin ${command} names no file`)
          continue
        }
        const where = relative(root, file).replaceAll('\\', '/')
        if (!(await exists(file))) {
          failures.push(`${where}: not built; run \`pnpm build\` first`)
          continue
        }
        const run = spawnSync(process.execPath, [file, '--help'], { encoding: 'utf8', timeout: 60_000 })
        if (run.status !== 0) failures.push(`${where} --help (${command}): exit code ${String(run.status)}: ${(run.stderr || run.stdout).split('\n')[0] ?? ''}`)
        else commands += 1
      }
      for (const entry of await entriesOf(join(root, 'packages', group, name))) {
        const where = relative(root, entry).replaceAll('\\', '/')
        if (!(await exists(entry))) {
          failures.push(`${where}: not built; run \`pnpm build\` first`)
          continue
        }
        try {
          const packageName = (JSON.parse(await readFile(join(root, 'packages', group, name, 'package.json'), 'utf8')) as { name: string }).name
          if ((await readFile(entry, 'utf8')).trimStart().startsWith(BROWSER_PLUGIN_PREFIX)) {
            const problem = await browserPluginProblem(entry, packageName)
            if (problem !== undefined) {
              failures.push(`${where}: browser plugin bundle ${problem}`)
              continue
            }
          } else await import(pathToFileURL(entry).href)
          loaded += 1
        } catch (error) {
          failures.push(`${where}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`)
        }
      }
    }
  }
  const cliEntry = join(root, 'apps/cli/lib/main.js')
  if (!(await exists(cliEntry))) failures.push('apps/cli/lib/main.js: not built; run `pnpm build` first')
  else {
    const cli = spawnSync(process.execPath, [cliEntry, 'help'], { encoding: 'utf8', timeout: 60_000, killSignal: 'SIGKILL' })
    if (cli.status !== 0) failures.push(`apps/cli/lib/main.js help: exit code ${String(cli.status)}: ${(cli.stderr || cli.stdout).split('\n')[0] ?? ''}`)
  }
  for (const failure of failures) process.stderr.write(`${failure}\n`)
  process.stdout.write(`check:smoke loaded ${loaded} compiled package entries, ran ${commands} package command(s) with --help, and ran the CLI, ${failures.length} failure(s)\n`)
  return failures.length === 0 ? 0 : 1
}

if (import.meta.main) process.exitCode = await main()
