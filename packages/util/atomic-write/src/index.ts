/**
 * Atomic file replacement and writer coordination.
 * `writeFileAtomic` writes a random-suffix sibling with exclusive create and
 * the caller's permission bits, then renames it over the target, so readers
 * observe either the old or the new complete content and a replaced file ends
 * up with exactly the stated mode. `withFileLock` serializes cross-process
 * writers of one file through a `wx`-created `<file>.lock` sibling, so a
 * read-modify-write cycle can never resurrect a state another writer just
 * replaced; readers stay lock-free because the rename commit is atomic. A lock
 * whose recorded local holder process no longer exists is taken over.
 * @module @game-agent/atomic-write
 */

import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { GameAgentError } from '@game-agent/error'

const WINDOWS_TRANSIENT_RENAME_ERRORS: ReadonlySet<string> = new Set(['EACCES', 'EBUSY', 'EPERM'])
const WINDOWS_RENAME_RETRY_INITIAL_MS = 20
const WINDOWS_RENAME_RETRY_MAX_MS = 200
const WINDOWS_RENAME_RETRY_LIMIT = 8

/** Whether Windows reported temporary interference with an atomic replacement. */
function isTransientWindowsRenameError(error: unknown): boolean {
  if (process.platform !== 'win32') return false
  return WINDOWS_TRANSIENT_RENAME_ERRORS.has((error as NodeJS.ErrnoException | null)?.code ?? '')
}

/** Replace the target after bounded retries for transient Windows interference. */
async function renameAtomicTemp(temp: string, filename: string): Promise<void> {
  let delay = WINDOWS_RENAME_RETRY_INITIAL_MS
  for (let retries = 0;; retries += 1) {
    try {
      await rename(temp, filename)
      return
    } catch (error) {
      if (!isTransientWindowsRenameError(error)) throw error
      if (retries >= WINDOWS_RENAME_RETRY_LIMIT) throw error
    }
    await new Promise(resolve => setTimeout(resolve, delay))
    delay = Math.min(delay * 2, WINDOWS_RENAME_RETRY_MAX_MS)
  }
}

/**
 * Filesystem options for {@link writeFileAtomic}; `mode` is required so the
 * permission decision stays visible at every call site.
 */
export interface WriteFileAtomicOptions {
  /**
   * Permission bits stamped on the fresh temp inode and carried through the
   * rename (subject to the process umask, like every fresh inode).
   */
  mode: number
  /**
   * Permission bits for parent directories this call creates (subject to the
   * umask; existing directories keep their mode). Omission uses the mkdir
   * default — pass `0o700` when the tree holds user-private data.
   */
  dirMode?: number
}

/**
 * Replace `filename` with `content` in one atomic step, creating parent
 * directories. The content is first written to a random-suffix sibling opened
 * with exclusive create (`wx`): the open refuses to follow a symlink planted
 * at the temp path, and the fresh inode carries `options.mode` through the
 * rename, so replacing a wider-permission file narrows it without a chmod
 * race. The rename also replaces a symlinked target itself instead of writing
 * through to its referent, and the same-directory sibling keeps the rename on
 * one filesystem. Windows replacement retries transient `EACCES`, `EBUSY`,
 * and `EPERM` failures for a bounded interval while the complete temp file
 * remains the rename source. On any remaining failure the temp file is
 * removed and the failure rethrown. Crash durability (fsync) is out of scope.
 * @param filename - final path receiving the content.
 * @param content - complete next file content.
 * @param options - permission bits for the replacement inode.
 */
export async function writeFileAtomic(filename: string, content: string | Uint8Array, options: WriteFileAtomicOptions): Promise<void> {
  await mkdir(dirname(filename), {
    recursive: true,
    ...options.dirMode === undefined ? {} : { mode: options.dirMode },
  })
  // Durability is limited: neither the file nor its parent directory is
  // fsynced, and owner-only permissions are not enforced on Windows.
  const temp = `${filename}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await writeFile(temp, content, { mode: options.mode, flag: 'wx' })
    await renameAtomicTemp(temp, filename)
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** Whether an exclusive create found an existing lock. */
async function isLockContention(error: unknown, lockPath: string): Promise<boolean> {
  const code = (error as NodeJS.ErrnoException | null)?.code
  if (code === 'EEXIST') return true
  if (code !== 'EPERM') return false
  try {
    await lstat(lockPath)
    return true
  } catch {
    // Keep the original EPERM authoritative when lock existence is unproven.
    return false
  }
}

/** Only a complete PID record, optionally carrying a lease token, can prove an exit. */
function holderExited(record: string): boolean {
  const match = /^(\d+)(?: [0-9a-f]{32})?\n$/.exec(record)
  if (!match) return false
  const pid = Number(match[1])
  // PID 0 addresses the caller's process group, and the probe accepts only positive int32 PIDs.
  if (pid === 0 || pid > 0x7fffffff) return false
  // This process is running; a runtime whose probe cannot see itself must not take over its own lock.
  if (pid === process.pid) return false
  try {
    process.kill(pid, 0)
    return false
  } catch (error) {
    // EPERM means the process exists under another user.
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

/** The lock file's content, or undefined when it cannot be read. */
async function readLockRecord(lockPath: string): Promise<string | undefined> {
  try {
    return await readFile(lockPath, 'utf8')
  } catch (error) {
    // A lock that vanished, or that Windows is still deleting, proves nothing about a holder.
    void error
    return undefined
  }
}

/** Read a lock record while preserving permission and I/O failures for operators. */
async function readLockRecordStrict(lockPath: string): Promise<string | undefined> {
  try {
    return await readFile(lockPath, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

function lockFingerprint(record: string): string {
  return createHash('sha256').update(record).digest('hex')
}

/**
 * Remove the lock when its recorded holder exited. Contenders that read the
 * same record serialize on a claim file named after it and a cleanup mutex
 * shared with operator cleanup and normal release. Under those boundaries,
 * the claimant re-reads the lock and probes its PID again, and removes it only
 * when it still holds that record and that PID is still gone: the record's
 * holder can no longer release it, and no other contender can remove it
 * without the claim, so a removal never deletes a lock another contender
 * acquired after the dead holder's, including one whose holder reused the PID.
 * @returns Whether this call removed the dead holder's lock.
 */
async function takeOverExitedLock(lockPath: string): Promise<boolean> {
  const record = await readLockRecord(lockPath)
  if (record === undefined || !holderExited(record)) return false
  const claim = `${lockPath}.takeover-${createHash('sha256').update(record).digest('hex').slice(0, 16)}`
  try {
    await writeFile(claim, `${process.pid}\n`, { mode: 0o600, flag: 'wx' })
  } catch (error) {
    // Another contender owns the claim for this record, or Windows still deletes the claim it released.
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'EEXIST' || code === 'EPERM') return false
    throw error
  }
  try {
    const cleanupMutexFilename = `${lockPath}.cleanup`
    try {
      return await withFileLock(cleanupMutexFilename, async () => {
        if (await readLockRecord(lockPath) !== record || !holderExited(record)) return false
        try {
          await rm(lockPath, { force: true })
        } catch (error) {
          // Windows can refuse the removal while other software briefly holds the file; the next attempt retries.
          void error
          return false
        }
        return true
      }, { waitMs: 0, crossHost: true })
    } catch (error) {
      if (error instanceof FileLockError) return false
      throw error
    }
  } finally {
    await rm(claim, { force: true }).catch((error: unknown) => {
      // A claim left behind names a record that is no longer the lock, so it blocks no later takeover.
      void error
    })
  }
}

/**
 * Retry cadence for a contended lock. These stay robustness invariants of the
 * cross-process write protocol rather than deployment tunables: they govern how
 * often a contender asks, which no caller has a reason to vary.
 */
const LOCK_RETRY_INITIAL_MS = 20
const LOCK_RETRY_MAX_MS = 200

/**
 * How long a contender waits when the caller states no limit — sized for the
 * render-and-rename cycle every call site had when this package was written.
 * Expiry fails the contender rather than guessing whether the existing lock
 * still has an owner. How long is *worth* waiting is a property of the
 * operation the lock holder runs, which is why {@link FileLockOptions.waitMs}
 * exists; the value here is the floor for an operation that does file work
 * alone.
 */
const DEFAULT_LOCK_WAIT_MS = 2_000

/** Options for one {@link withFileLock} acquisition. */
export interface FileLockOptions {
  /** Cancel acquisition and contention waits; the operation owns cancellation after it starts. */
  signal?: AbortSignal
  /**
   * Maximum time to wait for the lock, in milliseconds. State one when the
   * holder's operation legitimately runs longer than file work — a credential
   * mutation that refreshes a token performs a network round trip while
   * holding the lock, and leaving the default in place would fail every other
   * writer of the same file for the duration. Waiting is productive: a
   * contender that acquires the lock afterwards re-reads the committed state.
   */
  waitMs?: number
  /**
   * Use only the atomic lock-file create for a shared filesystem. Local PID
   * probes cannot identify a process on another host, so stale-lock takeover
   * is disabled and a contending writer times out instead of guessing.
   */
  crossHost?: boolean
}

/**
 * A {@link withFileLock} acquisition failure. `FILE_LOCK_TIMEOUT`: another
 * writer still held the lock at the wait deadline and the operation did not
 * start, so the caller may retry after that writer finishes.
 */
export class FileLockError extends GameAgentError {
  override readonly code: 'FILE_LOCK_TIMEOUT'
  /** The contended `<filename>.lock` path. */
  readonly lockPath: string

  constructor(lockPath: string) {
    super(`atomic-write: timed out waiting for the writer lock at ${lockPath}`, 'FILE_LOCK_TIMEOUT')
    this.name = 'FileLockError'
    this.code = 'FILE_LOCK_TIMEOUT'
    this.lockPath = lockPath
  }
}

/** A lock snapshot returned to an operator before explicit cleanup. */
export interface FileLockInspection {
  readonly lockPath: string
  readonly cleanupLockPath: string
  readonly record?: string
  readonly fingerprint?: string
}

/** Result of an explicit operator cleanup attempt. */
export interface FileLockCleanupResult {
  readonly status: 'removed' | 'unchanged' | 'contended'
  readonly lockPath: string
  readonly expectedFingerprint: string
  readonly observedFingerprint?: string
}

/** Inspect a writer lock without changing it. */
export async function inspectFileLock(filename: string): Promise<FileLockInspection> {
  const lockPath = `${filename}.lock`
  const record = await readLockRecordStrict(lockPath)
  return {
    lockPath,
    cleanupLockPath: `${lockPath}.cleanup.lock`,
    ...(record === undefined ? {} : { record, fingerprint: lockFingerprint(record) }),
  }
}

/**
 * Explicitly remove one known lock record after an operator has established
 * that the holder is no longer active. The expected record is compared again
 * while a separate shared-filesystem cleanup mutex is held. No PID, mtime, or
 * TTL inference is performed. A cleanup mutex already held by another
 * operator returns `contended` and leaves the target lock untouched.
 */
export async function clearFileLock(filename: string, expectedRecord: string): Promise<FileLockCleanupResult> {
  if (!expectedRecord || !expectedRecord.endsWith('\n')) throw new GameAgentError('Expected file lock record is invalid', 'INVALID_FILE_LOCK_RECORD')
  const lockPath = `${filename}.lock`
  const cleanupMutexFilename = `${lockPath}.cleanup`
  const cleanupLockPath = `${cleanupMutexFilename}.lock`
  const expectedFingerprint = lockFingerprint(expectedRecord)
  try {
    return await withFileLock(cleanupMutexFilename, async () => {
      const current = await readLockRecordStrict(lockPath)
      if (current === undefined || current !== expectedRecord) {
        return {
          status: 'unchanged',
          lockPath,
          expectedFingerprint,
          ...(current === undefined ? {} : { observedFingerprint: lockFingerprint(current) }),
        }
      }
      try {
        await rm(lockPath, { force: true })
      } catch (error) {
        throw new GameAgentError('Could not remove the requested file lock', 'FILE_LOCK_CLEANUP_FAILED', { cause: error })
      }
      return { status: 'removed', lockPath, expectedFingerprint, observedFingerprint: expectedFingerprint }
    }, { waitMs: 0, crossHost: true })
  } catch (error) {
    if (error instanceof FileLockError && error.lockPath === cleanupLockPath) {
      return { status: 'contended', lockPath, expectedFingerprint }
    }
    throw error
  }
}

/**
 * Hold the cross-process writer lock for `filename` around one operation. The
 * lock is a `wx`-created sibling (`<filename>.lock`); paired with the
 * rename-based commit of {@link writeFileAtomic}, readers stay lock-free and
 * only writers contend. `EEXIST` is contention directly; an `EPERM` is
 * contention only when a fresh `lstat` confirms the lock path exists, covering
 * Windows exclusive-create behavior. Windows retries one unconfirmed EPERM
 * because the holder can release before the probe; a repeated unconfirmed
 * permission error is rethrown. The lock records its holder's PID and random
 * token. A contender
 * removes the lock and retries at once when no process with that PID exists
 * (`ESRCH`); any other lock, including one whose holder exists under another
 * user (`EPERM`) or whose record is incomplete, is waited for. Contention backs
 * off exponentially and times out after the deadline. A holder whose PID a
 * live process reused keeps its lock until an operator removes it. Takeover
 * proves only that the recorded process exited: an operation that starts other
 * writers must stop them with it or leave its successor a way to find them.
 * PIDs are compared on the contender's host. Set `crossHost` for a shared
 * filesystem so no contender removes a lock based on a remote PID. A crashed
 * remote holder then requires operator cleanup or a higher-level recovery
 * protocol. The parent directory must exist.
 * @param filename - the file whose writers this lock serializes.
 * @param operation - the read-render-commit cycle to run while holding the lock.
 * @param options - acquisition options; omitted waits {@link DEFAULT_LOCK_WAIT_MS}.
 * @returns the operation's result; the lock releases on both outcomes.
 * @throws {FileLockError} `FILE_LOCK_TIMEOUT` when the lock is still held at the deadline.
 */
export async function withFileLock<T>(
  filename: string,
  operation: () => Promise<T>,
  options?: FileLockOptions,
): Promise<T> {
  const lockPath = `${filename}.lock`
  const record = `${process.pid} ${randomBytes(16).toString('hex')}\n`
  await acquireLock(lockPath, record, options)
  try {
    options?.signal?.throwIfAborted()
    return await operation()
  } finally {
    await releaseFileLock(filename, record)
  }
}

async function acquireLock(lockPath: string, record: string, options?: FileLockOptions): Promise<void> {
  const deadline = Date.now() + (options?.waitMs ?? DEFAULT_LOCK_WAIT_MS)
  let delay = LOCK_RETRY_INITIAL_MS
  let retriedUnconfirmedPermissionError = false
  for (;;) {
    options?.signal?.throwIfAborted()
    try {
      await writeFile(lockPath, record, { mode: 0o600, flag: 'wx' })
      return
    } catch (error) {
      if (!await isLockContention(error, lockPath)) {
        // Windows can release the competing lock between exclusive create and lstat.
        if (process.platform !== 'win32'
          || (error as NodeJS.ErrnoException | null)?.code !== 'EPERM'
          || retriedUnconfirmedPermissionError) throw error
        retriedUnconfirmedPermissionError = true
      } else if (!options?.crossHost && await takeOverExitedLock(lockPath)) continue
    }
    if (Date.now() >= deadline) {
      throw new FileLockError(lockPath)
    }
    await wait(delay, undefined, { signal: options?.signal })
    delay = Math.min(delay * 2, LOCK_RETRY_MAX_MS)
  }
}

/** Release a lock only while holding a mutex that serializes operator cleanup. */
async function releaseFileLock(filename: string, record: string): Promise<void> {
  const lockPath = `${filename}.lock`
  const cleanupMutexFilename = `${lockPath}.cleanup`
  const cleanupLockPath = `${cleanupMutexFilename}.lock`
  const cleanupRecord = `${process.pid} ${randomBytes(16).toString('hex')}\n`
  await acquireLock(cleanupLockPath, cleanupRecord, { waitMs: DEFAULT_LOCK_WAIT_MS, crossHost: true })
  try {
    if (await readLockRecordStrict(lockPath) === record) await rm(lockPath, { force: true })
  } finally {
    if (await readLockRecordStrict(cleanupLockPath) === cleanupRecord) await rm(cleanupLockPath, { force: true })
  }
}

/** A long-lived writer can lose its lock while waiting for an external event. */
export interface FileLease {
  readonly token: string
  /** Serialize a short commit with lease replacement. A lost lease skips the commit and returns undefined. */
  runIfOwned<T>(commit: () => Promise<T>): Promise<T | undefined>
}

/** Check a local lease at a synchronous admission boundary. Missing or unreadable files throw. */
export function holdsFileLease(filename: string, pid: number, token: string): boolean {
  return /^[0-9a-f]{32}$/.test(token) && readFileSync(`${filename}.lock`, 'utf8') === `${pid} ${token}\n`
}

/**
 * Acquire one local writer lease without waiting for an existing owner.
 * Each acquisition gets a fresh identity even when a PID is reused. The
 * short inner lock keeps a successor from acquiring between an ownership
 * check and the previous owner's commit or cleanup.
 */
export async function withFileLease<T>(filename: string, operation: (lease: FileLease) => Promise<T>): Promise<T> {
  const lockPath = `${filename}.lock`
  const token = randomBytes(16).toString('hex')
  const record = `${process.pid} ${token}\n`
  await withFileLock(lockPath, () => acquireLock(lockPath, record, { waitMs: 0 }), { waitMs: 0 })
  const lease: FileLease = {
    token,
    runIfOwned: commit => withFileLock(lockPath, async () => {
      if (await readLockRecord(lockPath) !== record) return undefined
      return commit()
    }),
  }
  try {
    return await operation(lease)
  } finally {
    await lease.runIfOwned(() => rm(lockPath, { force: true }))
  }
}
