/**
 * Responsibilities: `game-agent attach`: run the terminal attach client against a running host.
 * Contracts: Resolves the `game-agent-attach` command of `@game-agent/client-attach` from its manifest and runs it as
 *   a child process with the remaining arguments and inherited standard streams; resolves to the child's exit code
 *   (1 when it ended by a signal). While the child runs, this process ignores SIGINT so that Ctrl+C reaches the
 *   client, which decides between cancelling the turn and detaching. Without a build, the client's source entry
 *   runs through tsx.
 * Constraints: The attach client is Client code, which Host code such as this CLI must not import
 *   (`packages/AGENTS.md`, Node-hosted Client packages); a separate process keeps the two compiler faces apart.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CLIENT_PACKAGE = '@game-agent/client-attach'
const CLIENT_COMMAND = 'game-agent-attach'

/** How to start the attach client: Node arguments before the client's own. */
export interface AttachLaunch {
  readonly nodeArgs: readonly string[]
}

/**
 * Locate the attach client's command.
 * @param resolve - module resolver for tests; `import.meta.resolve` when omitted.
 * @returns the Node arguments that start it.
 * @throws {Error} when the package declares no `game-agent-attach` command.
 */
export function resolveAttachLaunch(resolve?: (specifier: string) => string): AttachLaunch {
  // `import.meta.resolve` with a literal specifier, so the dependency check sees the package is used, never imported.
  const manifestUrl = resolve === undefined
    ? import.meta.resolve('@game-agent/client-attach/package.json')
    : resolve(`${CLIENT_PACKAGE}/package.json`)
  const manifestPath = fileURLToPath(manifestUrl)
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { bin?: Record<string, string> }
  const target = manifest.bin?.[CLIENT_COMMAND]
  if (target === undefined) throw new Error(`${CLIENT_PACKAGE} declares no ${CLIENT_COMMAND} command`)
  const dir = dirname(manifestPath)
  const built = join(dir, target)
  if (existsSync(built)) return { nodeArgs: [built] }
  // An unbuilt checkout: run the source entry the convention pairs with `./lib/<name>.js`.
  const source = join(dir, target.replace(/^\.\/lib\//, 'src/').replace(/\.js$/, '.ts'))
  const loader = resolve === undefined ? import.meta.resolve('tsx/esm') : resolve('tsx/esm')
  return { nodeArgs: ['--conditions=@game-agent/source', '--import', loader, source] }
}

/**
 * Run `game-agent attach`.
 * @param argv - arguments after `attach`.
 * @param launch - how to start the client; resolved from the package by default.
 * @returns the exit code to report.
 */
export async function attachCommand(argv: readonly string[], launch: AttachLaunch = resolveAttachLaunch()): Promise<number> {
  const child = spawn(process.execPath, [...launch.nodeArgs, ...argv], { stdio: 'inherit' })
  // The terminal delivers Ctrl+C to the whole process group; the client handles it, so this process must not exit.
  const ignore = (): void => {}
  process.on('SIGINT', ignore)
  try {
    return await new Promise<number>((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (code) => { resolve(code ?? 1) })
    })
  } finally {
    process.off('SIGINT', ignore)
  }
}
