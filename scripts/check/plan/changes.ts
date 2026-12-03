/**
 * Responsibilities: Read the complete repository delta and exact Git inputs for a change plan.
 * Contracts: Includes both sides of renames, deleted inputs, staged and unstaged edits, and non-ignored new files.
 * Constraints: Read-only Git operations; paths and refs are arguments, never shell source. Git failures are fatal.
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { compareCodeUnits } from '../../../packages/kernel/kit/src/order.ts'
import { repositoryTool } from '../../repository-tools.ts'

export { compareCodeUnits } from '../../../packages/kernel/kit/src/order.ts'

/** Execute a read-only Git command at a known repository root. */
export function git(root: string, args: readonly string[]): string {
  return execFileSync(repositoryTool('git', root), [...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

/** Non-ignored project files, including files that have not been staged yet. */
export function projectFiles(root: string): string[] {
  return [...new Set(git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean))].sort(compareCodeUnits)
}

/** Current PR delta, plus local work. --no-renames preserves the removed input of every move. */
export function changedFiles(root: string, base: string): string[] {
  const ancestor = git(root, ['merge-base', base, 'HEAD']).trim()
  const committed = git(root, ['diff', '--name-only', '--no-renames', '-z', ancestor, 'HEAD'])
  const local = git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD'])
  const added = git(root, ['ls-files', '--others', '--exclude-standard', '-z'])
  return [...new Set(`${committed}\0${local}\0${added}`.split('\0').filter(Boolean))].sort(compareCodeUnits)
}

/** Hash path identities and file bytes, recording deletions rather than ignoring them. */
export function hashFiles(root: string, files: readonly string[], prefix: string): string {
  const hash = createHash('sha256').update(prefix)
  for (const file of [...new Set(files)].sort(compareCodeUnits)) {
    hash.update('\0').update(file).update('\0')
    try {
      hash.update(readFileSync(resolve(root, file)))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      hash.update('<deleted>')
    }
  }
  return hash.digest('hex')
}

/** Hash binary artifacts or a coverage report without normalizing their bytes. */
export function fileDigest(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

/** Resolve a ref to its immutable commit identity. */
export function commitOf(root: string, ref: string): string {
  return git(root, ['rev-parse', '--verify', `${ref}^{commit}`]).trim()
}

/** Resolve the immutable content tree of a commit. */
export function treeOf(root: string, ref = 'HEAD'): string {
  return git(root, ['rev-parse', '--verify', `${ref}^{tree}`]).trim()
}
