---
description: "Atomic file replacement via exclusive-create sibling temp file and rename (writeFileAtomic) plus PID-tracked cross-process writer lock (withFileLock)."
kind: "package-library"
---

# @game-agent/atomic-write

English | [中文](README.zh.md)

## Summary

`@game-agent/atomic-write` provides atomic file replacement (`writeFileAtomic`), cross-process writer serialization (`withFileLock`), and operator lock maintenance (`inspectFileLock`, `clearFileLock`) for **game-agent** stores. `writeFileAtomic` writes to a random-suffix sibling file opened with exclusive create (`wx`) and explicit permission bits before renaming it over the target, keeping readers lock-free. `withFileLock` coordinates read-modify-write cycles through a `<filename>.lock` sibling and takes over locks whose recorded PID exited in local mode. Callers sharing a trusted filesystem across hosts can set `crossHost: true` to disable local PID takeover and preserve mutual exclusion across PID namespaces. `FileTakeoverCommandStore` and `FileResourceCoordinator` use this mode. It omits `fsync` durability.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to use it

Use `@game-agent/atomic-write` whenever persisting critical files (`@game-agent/app-boot`, `@game-agent/config-editor`, `@game-agent/credentials-local`, `@game-agent/fleet`, `@game-agent/llm-messages`) so concurrent readers never observe partial writes and concurrent writers do not clobber updates. It is a plain utility library with no kernel plugin interface.

### Entry point

Combine `withFileLock` around read-modify-write cycles with `writeFileAtomic` for the commit step, passing explicit `mode` permission bits. See [`src/index.ts`](src/index.ts) for full option and error contracts.

```ts
import { withFileLock, writeFileAtomic } from '@game-agent/atomic-write'

await withFileLock('/path/to/state.json', async () => {
  await writeFileAtomic('/path/to/state.json', '{"ok":true}\n', { mode: 0o600, dirMode: 0o700 })
})
```

`writeFileAtomic` resolves after renaming the temp file and removes the temp file on failure. `withFileLock` returns the `operation` result and removes `<filename>.lock` in `finally`, or throws `FileLockError` (`code: 'FILE_LOCK_TIMEOUT'`) when contention outlasts `waitMs` (default `2000` ms).

Set `crossHost: true` whenever the lock file can be observed from another host. This mode never removes a contended lock from a local PID probe, so a crashed remote holder remains until an operator or a higher-level recovery protocol removes it. A timeout is safer than guessing that a remote process exited.

For an explicit operator recovery, call `inspectFileLock(filename)` and retain the returned complete `record`. After independently confirming that the holder is no longer active, pass that exact record to `clearFileLock(filename, record)`. The cleanup rechecks the record under a separate shared-filesystem cleanup mutex and returns `removed`, `unchanged`, or `contended`. It never uses PID, mtime, or TTL inference, and a cleanup failure leaves the target lock in place.

Use `withFileLease` for a long-running writer. Each acquisition records the PID and a fresh token in `<filename>.lock`. An existing owner causes an immediate `FileLockError`. Wrap each short commit in `lease.runIfOwned`. It returns `undefined` without calling the commit if ownership has changed. Lease acquisition, commits and cleanup share a short lock at `<filename>.lock.lock`. Use `holdsFileLease(filename, pid, token)` for a synchronous ownership check. A missing or unreadable lock throws.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how atomic commits, Windows retries, and stale-lock takeover work; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`writeFileAtomic` creates parent directories (`mkdir` with optional `dirMode`), opens `<filename>.<12-hex>.tmp` with flag `'wx'` and `options.mode` so symlinks are never followed and permissions narrow without a `chmod` race, and renames over `filename`. On Windows, `renameAtomicTemp` retries transient `EACCES`, `EBUSY`, and `EPERM` errors with exponential backoff (`20` ms to `200` ms, up to `8` retries). `withFileLock` writes `${process.pid} ${randomToken}\n` to `<filename>.lock` (`mode: 0o600`, flag `'wx'`), distinguishes `EEXIST` and confirmed Windows `EPERM` contention via `lstat`, and probes the holder PID with `process.kill(pid, 0)` only when `crossHost` is false. Local-mode `ESRCH` takeover uses a SHA-256-keyed `.takeover-<hash>` claim file before removing the dead lock. Cross-host mode waits for the lock or returns `FILE_LOCK_TIMEOUT`. `clearFileLock` serializes operators through `<filename>.lock.cleanup.lock`, rechecks the expected record, and removes only that exact record. A releasing writer also compares its complete record before removal, so an old holder cannot delete a successor lock.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Atomic writes, PID locks, writer leases and ownership checks |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/error`](../error/README.md) — `GameAgentError` base class extended by `FileLockError`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/atomic-write` handles filesystem atomicity and lock coordination with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/atomic-write` emits no model-facing prompt sections or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect host OS semantics and the intentionally lightweight lock protocol:

- **No `fsync` crash durability**: Neither the replacement file nor its parent directory is `fsync`ed before or after `rename`, and Windows does not enforce POSIX owner-only `mode` bits.
- **Local stale-lock recovery**: The default mode probes holder liveness via `process.kill(pid, 0)` and therefore requires one host PID namespace. PID reuse by another live process prevents automatic takeover.
- **Shared-filesystem mode**: Set `crossHost: true` when writers can run on different hosts or PID namespaces. The atomic `wx` lock remains safe across those writers, while stale-lock takeover is disabled because a local probe cannot prove a remote process exited. A crashed remote holder must be cleaned up by an operator or a higher-level recovery protocol before another writer can proceed.
- **Explicit cleanup proof**: `clearFileLock` requires the complete record returned by `inspectFileLock`. A mismatched record is left untouched, an active cleanup returns `contended`, and removal errors use `FILE_LOCK_CLEANUP_FAILED` while preserving the target lock.
- **Cleanup mutex recovery**: A process crash during operator cleanup can leave `<filename>.lock.cleanup.lock`. Inspect it by calling `inspectFileLock` with `filename + ".lock.cleanup"`, then clear that exact record before retrying the original cleanup.
- **Parent directory must exist for locking**: Unlike `writeFileAtomic` (which creates parent directories recursively), `withFileLock` requires the target file's parent directory to exist beforehand.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
