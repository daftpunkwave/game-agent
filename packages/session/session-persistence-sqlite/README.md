---
description: "SQLite Session persistence provider storing batched Zstandard/UTF-8 event frames with legacy JSONL import and group commit."
kind: "package-reference"
---

# @game-agent/session-persistence-sqlite

English | [中文](README.zh.md)

## Summary

`@game-agent/session-persistence-sqlite` implements [`ctx.sessionPersistence`](../session-persistence/README.md) over Node's built-in `node:sqlite` engine (storing databases inside `<root>/.segments/sessions.sqlite`). It packs logical session events into bounded UTF-8 or Zstandard frames (`frameEvents`), uses group commit for concurrent live buffers (`LiveWriteBuffer`), enforces cross-process session write leases, and safely imports legacy `@game-agent/session-persistence-jsonl` logs on demand.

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

Mount `@game-agent/session-persistence-sqlite` as an alternative to `@game-agent/session-persistence-jsonl` when consolidating session headers and compressed event frames inside SQLite for high-concurrency group commit and fast random slice reads.

### Minimal configuration

`@game-agent/session-persistence-sqlite` extends `@game-agent/session-persistence-jsonl`'s `Config` (`root`, `compression`, `listConcurrency`) with optional `frameEvents` in [`src/index.ts`](src/index.ts):

```yaml
- id: session-persistence-sqlite
  name: '@game-agent/session-persistence-sqlite'
  config:
    root: !!js ctx.gameAgentPath('sessions')
    compression: zstd
```

| Field | Default | Purpose |
|---|---|---|
| `root` | (required) | Directory holding `.segments/sessions.sqlite` and any legacy JSONL sessions |
| `compression` | `'zstd'` | Frame compression (`'zstd'` when smaller, else raw UTF-8 JSON lines) |
| `frameEvents` | Backend default | Maximum logical events packed into one compressed/decoded SQLite frame |
| `listConcurrency` | `DEFAULT_LIST_CONCURRENCY` | Concurrent inspection cap during legacy migration / `list()` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Inside `apply`, the provider composes an isolated legacy `JsonlSessionPersistence` instance exclusively for safe takeover of legacy JSONL files (`LegacySessionMigration` in `migration.ts`) alongside `SqliteSessionPersistence` (`persistence.ts`). `SqliteStore` (`sqlite.ts`) indexes session records by `trace_uuid`, encodes event batches cleanly in `frame.ts`, validates rows with `codec.ts`, and coordinates cross-process write leases via `lease.ts` and `win32.ts`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'session-persistence-sqlite'`), `Config`, isolated legacy JSONL handoff |
| [`src/persistence.ts`](src/persistence.ts) | `SqliteSessionPersistence` implementing `ctx.sessionPersistence` |
| [`src/sqlite.ts`](src/sqlite.ts) | `SqliteStore` and `SqliteSessionHandle` built over `node:sqlite` |
| [`src/frame.ts`](src/frame.ts) & [`src/codec.ts`](src/codec.ts) | Bounded event-frame compression (`FRAME_CODEC_UTF8`/`ZSTD`) and row validation |
| [`src/buffer.ts`](src/buffer.ts) & [`src/migration.ts`](src/migration.ts) | `LiveWriteBuffer` group commits and exclusive legacy JSONL import |
| [`src/lease.ts`](src/lease.ts), [`src/paths.ts`](src/paths.ts), [`src/win32.ts`](src/win32.ts) | Session artifact directories, locks, and Windows durable namespace helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projection packages.
- [`@game-agent/session-persistence`](../session-persistence/README.md) — shared `ctx.sessionPersistence` seam and storage invariants.
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.md) — pure-file JSONL alternative backend.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-persistence-sqlite` persists compressed SQLite event frames invisibly behind `ctx.sessionPersistence` without touching prompts or tools.

#### KV Cache effect

This backend affects disk layout and SQLite frame storage only, causing zero changes to prompt prefixes or KV Cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

SQLite event storage carries runtime and locking boundaries:

- Requires Node.js with built-in `node:sqlite` support (Node `24.22.3+`) and an explicit writable `root` directory.
- Maintains per-session filesystem write leases (`lease.ts`); concurrent writers targeting the same session fail with `SessionAlreadyOwnedError`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
