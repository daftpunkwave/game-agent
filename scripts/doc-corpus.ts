/**
 * Responsibilities: Discover repository Markdown and pairing files uniformly across all documentation gates.
 * Contracts: Returns tracked and non-ignored untracked documents as forward-slash repository-relative paths; non-Git fixtures use directory discovery.
 * Constraints: Uses Git and Node.js built-ins only; repository Git errors propagate, and dependency, build output, version-control, and cache directories are excluded.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { repositoryTool } from './repository-tools.ts'

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'lib',
  'dist',
  'coverage',
  '.cache',
  '.pnpm-store',
  '.game-agent',
  'tmp',
])

export interface DiscoveredFiles {
  readonly allMarkdown: readonly string[]
  readonly pairingScopeFiles: readonly string[]
}

const README_FILE = /(?:^|\/)readme(?:\.md|\.zh\.md|\.i18n\.yaml)$/i
const ROOT_PAIRED_FILE = /^(?:contributing|security)(?:\.md|\.zh\.md|\.i18n\.yaml)$/i

function hasGitCheckout(root: string): boolean {
  let directory = resolve(root)
  while (true) {
    if (lstatSync(join(directory, '.git'), { throwIfNoEntry: false }) !== undefined) return true
    const parent = dirname(directory)
    if (parent === directory) return false
    directory = parent
  }
}

function walk(root: string, dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(root, full, out)
      continue
    }
    if (!entry.isFile()) continue
    if (entry.name.endsWith('.md') || entry.name.endsWith('.i18n.yaml')) {
      out.push(relative(root, full).replaceAll('\\', '/'))
    }
  }
}

/**
 * Whether a repository-relative path belongs to the bilingual pairing scope before manifest exclusions.
 */
export function isPairingScopeCandidate(repoPath: string): boolean {
  return README_FILE.test(repoPath)
    || ROOT_PAIRED_FILE.test(repoPath)
    || repoPath === '.github/WORKFLOWS.md'
    || repoPath.startsWith('docs/')
}

/**
 * Discover project Markdown and `.i18n.yaml` files under `root`, excluding Git-ignored untracked files in checkouts.
 */
export function discoverDocumentationFiles(root: string): DiscoveredFiles {
  const discovered: string[] = []
  if (hasGitCheckout(root)) {
    const inventory = execFileSync(repositoryTool('git', root), ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.md', '*.i18n.yaml'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    for (const file of new Set(inventory.split('\0'))) {
      if (!file.endsWith('.md') && !file.endsWith('.i18n.yaml')) continue
      if (file.split('/').some((part) => SKIP_DIRS.has(part))) continue
      if (lstatSync(join(root, file), { throwIfNoEntry: false })?.isFile() !== true) continue
      discovered.push(file)
    }
  } else {
    walk(root, root, discovered)
  }
  discovered.sort((a, b) => a.localeCompare(b))
  const allMarkdown = discovered.filter((file) => file.endsWith('.md'))
  const pairingScopeFiles = discovered.filter((file) => isPairingScopeCandidate(file))
  return { allMarkdown, pairingScopeFiles }
}
