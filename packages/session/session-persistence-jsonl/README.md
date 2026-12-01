---
description: "JSONL durable session persistence provider (ctx.sessionPersistence) with generation files, Zstandard frames, write leases, and migrations."
kind: "package-reference"
---

# @game-agent/session-persistence-jsonl

English | [中文](README.zh.md)

## Summary

`@game-agent/session-persistence-jsonl` implements [`ctx.sessionPersistence`](../session-persistence/README.md) over immutable generation-addressed files inside `<root>/<project>/<session>/`. Supporting optional RFC 8878 Zstandard frame compression (`zstd` vs `none`), worker-isolated format migrations (`v0`–`v4`), OS write-ownership leases (`flock(2)` / Win32 locks), live write-behind buffering, and torn-tail truncation, it stores session logs portably and safely.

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

### When to choose it

Mount `@game-agent/session-persistence-jsonl` (included by default in `@game-agent/base`) for durable human-inspectable session logs on local filesystems. Choose `@game-agent/session-persistence-sqlite` when frame-batched SQLite storage is preferred.

### Minimal configuration

`@game-agent/session-persistence-jsonl` requires `root` and accepts compression and listing concurrency tuning in [`src/index.ts`](src/index.ts):

```yaml
- id: session-persistence-jsonl
  name: '@game-agent/session-persistence-jsonl'
  config:
    root: !!js ctx.gameAgentPath('sessions')
    compression: zstd
```

| Field | Default | Purpose |
|---|---|---|
| `root` | (required) | Absolute root directory for per-project / per-session files |
| `compression` | `JsonlCompressionSchema` (`zstd`) | Frame encoding for newly appended batches (`'zstd'` or `'none'`) |
| `listConcurrency` | `DEFAULT_LIST_CONCURRENCY` | Bounded parallel session inspection concurrency (`list()`) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Each write handle holds a process-exclusive lease (`SessionWriteLease` in `lease.ts` via `@game-agent/native-system` on POSIX and `win32.ts` handles on Windows) and queues batches through `JsonlHandleStorage` (`storage.ts`). On generation upgrades via `@game-agent/session-format-catalog`, immutable generation files preserve source evidence while a dedicated worker (`worker.ts`, `migration-verifier.ts`) verifies converted generations cleanly. Frame concatenation (`zstd.ts`) keeps Zstandard invisible above the storage seam.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `JsonlSessionPersistence` provider, `Config` schema, `apply`, handle coordination |
| [`src/storage.ts`](src/storage.ts) | Live write-behind handles, per-handle serialization, active writer tracking |
| [`src/generation.ts`](src/generation.ts) | Immutable generation files and whole-generation migration publication |
| [`src/format.ts`](src/format.ts) | Encoded project/session path layout (`format.ts`) and log scanning |
| [`src/lease.ts`](src/lease.ts) & [`src/win32.ts`](src/win32.ts) | Cross-process write leases (`flock` / Windows durable directory helpers) |
| [`src/zstd.ts`](src/zstd.ts) & [`src/zstd-*-decoder.ts`](src/zstd-public-decoder.ts) | Concatenated Zstandard frame compression and sync frame decoding |
| [`src/worker.ts`](src/worker.ts) & [`src/migration-verifier.ts`](src/migration-verifier.ts) | Worker-isolated verification of migrated generations |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of formats, persistence, and projections.
- [`@game-agent/session-persistence`](../session-persistence/README.md) — `ctx.sessionPersistence` service contract and fail-closed checks.
- [`@game-agent/session-persistence-sqlite`](../session-persistence-sqlite/README.md) — sibling SQLite backend importing legacy JSONL logs.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-persistence-jsonl` stores and compresses session log events on disk without adding prompts or tools.

#### KV Cache effect

This persistence backend manages disk storage and Zstandard frames invisibly behind `ctx.sessionPersistence`, leaving model KV Cache behavior unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

On-disk generation files and leases enforce strict concurrency and build invariants:

- Requires an explicit non-default `root` directory (`Config.root`); omitted or unreadable roots fail startup.
- Asserts `sessionFormatCatalog.currentVersion === SESSION_FORMAT_VERSION` at initialization and rejects mismatched format versions fail-closed.
- Single active writer per session enforced across processes via `SessionWriteLease`; concurrent writers fail with `SessionAlreadyOwnedError`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
