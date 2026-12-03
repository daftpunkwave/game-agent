/**
 * Responsibilities: Compute conservative workspace impact from runtime, test, and boot-composition dependencies.
 * Contracts: Uses the base and current graphs, so removals and dependency rewrites cannot erase affected consumers.
 * Constraints: Package-level over-selection is deliberate for dynamic plugins and file-backed fixtures.
 */
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import ts from 'typescript'
import { compareCodeUnits, git } from './changes.ts'
import { repositoryTool } from '../../repository-tools.ts'

/** Workspace package or app node with its normalized manifest dependencies. */
export interface PackageNode {
  readonly name: string
  readonly dir: string
  readonly dependencies: readonly string[]
}

interface Manifest {
  readonly name?: string
  readonly dependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
}

/** Return a package or app root, independent of whether its manifest still exists. */
export function packageRoot(file: string): string | undefined {
  return /^(packages\/[a-z0-9-]+\/[a-z0-9-]+|apps\/[a-z0-9-]+)(?:\/|$)/.exec(file)?.[1]
}

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0] ?? specifier
}

/** Runtime and dev dependencies both influence verification; dev edges include test-kit and fixture consumers. */
export function readPackageGraph(root: string, files: readonly string[]): PackageNode[] {
  const manifests = files.filter((file) => /^(packages\/[^/]+\/[^/]+|apps\/[^/]+)\/package\.json$/.test(file))
  const nodes: PackageNode[] = []
  for (const file of manifests) {
    let text: string
    try { text = readFileSync(resolve(root, file), 'utf8') } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
      throw error
    }
    const manifest = JSON.parse(text) as Manifest
    if (typeof manifest.name !== 'string') throw new Error(`${file}: package name is missing`)
    const dir = dirname(file).replaceAll('\\', '/')
    const dependencies = new Set(Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies, ...manifest.devDependencies }))
    // Relative test imports may cross package roots even when no manifest dependency was needed at runtime.
    for (const source of files.filter((candidate) => candidate.startsWith(`${dir}/`) && /\.[cm]?tsx?$/.test(candidate))) {
      let sourceText: string
      try { sourceText = readFileSync(resolve(root, source), 'utf8') } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
        throw error
      }
      for (const imported of ts.preProcessFile(sourceText, true, true).importedFiles) {
        if (imported.fileName.startsWith('@game-agent/')) dependencies.add(packageName(imported.fileName))
        else if (imported.fileName.startsWith('.')) {
          const target = resolve(root, dirname(source), imported.fileName).slice(resolve(root).length + 1).replaceAll('\\', '/')
          const targetRoot = packageRoot(target)
          if (targetRoot !== undefined && targetRoot !== dir) dependencies.add(`path:${targetRoot}`)
        }
      }
    }
    nodes.push({ name: manifest.name, dir, dependencies: [...dependencies].sort(compareCodeUnits) })
  }
  return nodes
}

/** Base manifests preserve edges removed by the PR. */
export function basePackageGraph(root: string, base: string): PackageNode[] {
  const files = git(root, ['ls-tree', '-r', '--name-only', '-z', base]).split('\0').filter((file) => /^(packages\/[^/]+\/[^/]+|apps\/[^/]+)\/package\.json$/.test(file))
  const contents = execFileSync(repositoryTool('git', root), ['cat-file', '--batch'], {
    cwd: root, input: files.map((file) => `${base}:${file}\n`).join(''), maxBuffer: 32 * 1024 * 1024,
  })
  let offset = 0
  return files.map((file) => {
    const end = contents.indexOf(10, offset)
    if (end < offset) throw new Error(`Missing Git object header for ${file}`)
    const header = contents.subarray(offset, end).toString('utf8')
    const size = Number(/^[a-f0-9]+ blob (\d+)$/.exec(header)?.[1])
    if (!Number.isSafeInteger(size) || size < 0) throw new Error(`Invalid Git manifest object: ${header}`)
    offset = end + 1
    const manifest = JSON.parse(contents.subarray(offset, offset + size).toString('utf8')) as Manifest
    offset += size + 1
    if (typeof manifest.name !== 'string') throw new Error(`${base}:${file}: package name is missing`)
    return {
      name: manifest.name,
      dir: dirname(file).replaceAll('\\', '/'),
      dependencies: Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies, ...manifest.devDependencies }).sort(compareCodeUnits),
    }
  })
}

/** Transitive consumers of changed packages across both graphs. */
export function affectedPackages(changed: readonly string[], graphs: readonly PackageNode[], all = false): string[] {
  const selected = new Set<string>(all ? graphs.map((node) => node.dir) : changed.map(packageRoot).filter((dir): dir is string => dir !== undefined))
  const byName = new Map<string, Set<string>>()
  for (const node of graphs) {
    const dirs = byName.get(node.name) ?? new Set<string>()
    dirs.add(node.dir)
    byName.set(node.name, dirs)
  }
  let expanded = true
  while (expanded) {
    expanded = false
    for (const node of graphs) {
      if (selected.has(node.dir)) continue
      if (node.dependencies.some((name) => name.startsWith('path:') ? selected.has(name.slice(5)) : [...byName.get(name) ?? []].some((dir) => selected.has(dir)))) {
        selected.add(node.dir)
        expanded = true
      }
    }
  }
  return [...selected].sort(compareCodeUnits)
}
