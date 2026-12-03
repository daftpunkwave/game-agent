/**
 * Responsibilities: Resolve installed Git, tar and GitHub CLI tools to canonical absolute executable paths.
 * Contracts: Search only fully qualified PATH directories; verify canonical targets, file type and executable access.
 * Constraints: Trust machine-provisioned installations, not checkout files or dependencies. No shell or implicit cwd lookup.
 */
import { accessSync, constants, lstatSync, realpathSync, statSync } from 'node:fs'
import { delimiter, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptRepository = fileURLToPath(new URL('../', import.meta.url))

function checkoutRoot(root: string): string | undefined {
  let directory = resolve(root)
  while (true) {
    if (lstatSync(join(directory, '.git'), { throwIfNoEntry: false }) !== undefined) return directory
    const parent = dirname(directory)
    if (parent === directory) return undefined
    directory = parent
  }
}

function untrustedPath(path: string, repositories: readonly string[]): boolean {
  if (path.split(/[\\/]/).some((part) => part.toLowerCase() === 'node_modules')) return true
  return repositories.some((root) => {
    const fromRoot = relative(root, path)
    return fromRoot === '' || (fromRoot !== '..' && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot))
  })
}

/** Resolve an installed tool outside checkouts and dependencies; fail instead of falling back to implicit lookup. */
export function repositoryTool(tool: 'git' | 'tar' | 'gh', root = scriptRepository, searchPath = process.env.PATH ?? ''): string {
  const repositories = [checkoutRoot(root) ?? resolve(root), scriptRepository].flatMap((directory) => [directory, realpathSync(directory)])
  const filename = process.platform === 'win32' ? `${tool}.exe` : tool
  for (const entry of searchPath.split(delimiter)) {
    const directory = process.platform === 'win32' && entry.startsWith('"') && entry.endsWith('"') ? entry.slice(1, -1) : entry
    if (!isAbsolute(directory) || (process.platform === 'win32' && parse(directory).root.length <= 1) || untrustedPath(directory, repositories)) continue
    try {
      const installedDirectory = realpathSync(directory)
      if (untrustedPath(installedDirectory, repositories) || checkoutRoot(directory) !== undefined || checkoutRoot(installedDirectory) !== undefined) continue
      const executable = realpathSync(join(installedDirectory, filename))
      if (untrustedPath(executable, repositories) || checkoutRoot(dirname(executable)) !== undefined || !statSync(executable).isFile()) continue
      accessSync(executable, constants.X_OK)
      return executable
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ELOOP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
    }
  }
  throw new Error(`No installed ${tool} executable found outside repository and node_modules directories on absolute PATH entries`)
}
