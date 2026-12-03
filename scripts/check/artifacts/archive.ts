/**
 * Responsibilities: Archive compiled workspace directories and restore only verified confined artifact members.
 * Contracts: Restoration verifies the receipt digest before extraction and refuses links, absolute paths and traversal.
 * Constraints: Archives contain only package/app lib and app dist directories. Dependencies are installed per runner, never restored.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileDigest, projectFiles } from '../plan/changes.ts'
import { repositoryTool } from '../../repository-tools.ts'

/** Compiled paths are confined to known package/app output roots, including their directories. */
export function safeMember(path: string): boolean {
  return !path.includes('\\') && !path.split('/').some((part) => part === '..' || part === 'node_modules') && !path.startsWith('/')
    && /^(?:packages\/[^/]+\/[^/]+\/lib|apps\/[^/]+\/(?:lib|dist))(?:\/|$)/.test(path)
}

/** Package outputs are generated once, then reused without rebuilding under a matching runtime fingerprint. */
export function packOutputs(root: string, archive: string): void {
  const directories = projectFiles(root)
    .filter((file) => /^(packages\/[^/]+\/[^/]+|apps\/[^/]+)\/package\.json$/.test(file))
    .flatMap((file) => {
      const dir = file.slice(0, -'package.json'.length)
      return file.startsWith('apps/') ? [dir + 'lib', dir + 'dist'] : [dir + 'lib']
    })
    .filter((dir) => existsSync(resolve(root, dir)))
  if (directories.length === 0) throw new Error('No compiled workspace outputs exist')
  const archivePath = resolve(archive)
  const tar = repositoryTool('tar', root)
  // GNU tar treats a drive-letter archive path as a remote host; a basename also works with Windows bsdtar.
  execFileSync(tar, ['--exclude=node_modules', '-czf', basename(archivePath), '-C', root.replaceAll('\\', '/'), '--', ...directories], {
    cwd: dirname(archivePath), stdio: 'inherit',
  })
}

/** Never extract an API-downloaded archive before checking bytes, names and entry types. */
export function restoreOutputs(root: string, archive: string, digest: string): void {
  if (!/^[a-f0-9]{64}$/.test(digest) || fileDigest(archive) !== digest) throw new Error('Compiled archive digest does not match the verification receipt')
  const archivePath = resolve(archive)
  const tar = repositoryTool('tar', root)
  const members = execFileSync(tar, ['-tzf', basename(archivePath)], { cwd: dirname(archivePath), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split(/\r?\n/).filter(Boolean)
  if (members.length === 0 || members.some((member) => !safeMember(member))) throw new Error('Compiled archive contains an unsafe path')
  const descriptions = execFileSync(tar, ['-tvzf', basename(archivePath)], { cwd: dirname(archivePath), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split(/\r?\n/).filter(Boolean)
  if (descriptions.some((line) => !['-', 'd'].includes(line[0] ?? ''))) throw new Error('Compiled archive contains a link or special file')
  execFileSync(tar, ['-xzf', basename(archivePath), '-C', root.replaceAll('\\', '/')], { cwd: dirname(archivePath), stdio: 'inherit' })
}

if (import.meta.main) {
  const [mode, archive, digest, ...extra] = process.argv.slice(2)
  if (archive === undefined || extra.length > 0) throw new Error('Usage: archive.ts <pack|restore> <archive> [digest]')
  if (mode === 'pack' && digest === undefined) packOutputs(process.cwd(), archive)
  else if (mode === 'restore' && digest !== undefined) restoreOutputs(process.cwd(), archive, digest)
  else throw new Error('Invalid archive command')
}
