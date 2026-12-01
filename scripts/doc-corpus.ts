/**
 * Responsibilities: Discover repository Markdown and pairing files uniformly across all documentation gates.
 * Contracts: Returns normalized forward-slash repository-relative paths while skipping dependency, build output, and version-control directories.
 * Constraints: Uses Node.js built-ins only; never descends into node_modules, .git, lib, dist, coverage, or temporary caches.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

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
    || repoPath.startsWith('docs/')
}

/**
 * Discover all authored Markdown and `.i18n.yaml` files under `root`.
 */
export function discoverDocumentationFiles(root: string): DiscoveredFiles {
  const discovered: string[] = []
  walk(root, root, discovered)
  discovered.sort((a, b) => a.localeCompare(b))
  const allMarkdown = discovered.filter((file) => file.endsWith('.md'))
  const pairingScopeFiles = discovered.filter((file) => isPairingScopeCandidate(file))
  return { allMarkdown, pairingScopeFiles }
}
