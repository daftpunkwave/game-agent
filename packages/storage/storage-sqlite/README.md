---
description: "SQLite KV storage backend (SqliteStorageBackend) using node:sqlite DatabaseSync to store units as per-table JSON rows under a configured database path or :memory:."
kind: "package-reference"
---

# @game-agent/storage-sqlite

English | [中文](README.zh.md)

## Summary

`@game-agent/storage-sqlite` registers `SqliteStorageBackend` as `'sqlite'` on `ctx.storage` and provides `storage.backend.sqlite`. Backed by Node's built-in `node:sqlite` (`DatabaseSync`), it stores unit versions in `units`, global singletons in `unit_globals`, and each table's records as `(key TEXT PRIMARY KEY, value TEXT NOT NULL)` rows in `u_<unit>_<table>` `STRICT` tables. It supports `:memory:` or owner-only disk files (`0o700` dir, `0o600` file), configurable `journalMode` (`wal`, `delete`, `truncate`, `persist`), and atomic batch deletes, while poisoning on failed rollbacks.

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

Mount `storage-sqlite` alongside `@game-agent/storage`, supply a database `path` (or `':memory:'`), and route domains to `'sqlite'` in `@game-agent/storage-domain`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/storage-sqlite` when you want single-file multi-unit storage, arbitrary non-path-safe record keys, or transactional batch deletes. Choose [`@game-agent/storage-json`](../storage-json/README.md) when human-readable JSON documents or `per-record` `backupRecord` recovery are needed.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; `path` is required and `journalMode` defaults to `'wal'` in [`src/index.ts`](src/index.ts):

```yaml
- id: storage-sqlite
  name: '@game-agent/storage-sqlite'
  config:
    path: !!js gameAgentHomePath('storages/storage.db')
    journalMode: wal
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `path` | `string` | required | Filesystem SQLite path (missing dirs `0o700`, missing file `0o600`) or `':memory:'` |
| `journalMode` | `'wal' \| 'delete' \| 'truncate' \| 'persist'` | `'wal'` | SQLite `PRAGMA journal_mode`; use rollback modes (`delete`/`truncate`/`persist`) on network mounts |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/schema.ts`, `openDatabase` creates missing parent directories (`0o700`) and new files (`0o600`, `wx`), applies `PRAGMA foreign_keys = ON` and the selected `journalMode`, checks `PRAGMA user_version` against `STORAGE_SQLITE_SCHEMA_VERSION` (`1`), ensures `units` and `unit_globals`, and stamps `user_version` last. In `src/index.ts`, `SqliteStorageBackend` reserves opening units synchronously to reject double-opens, verifies unit `version` / `compatibleVersions`, and creates `u_<unit>_<table>` `STRICT` tables. In `src/unit.ts`, `SqliteKvUnit` prepares upsert/delete/select statements once, parses JSON values into null-prototype maps (avoiding `__proto__` collisions), wraps batch deletes and first-write version upgrades in `BEGIN IMMEDIATE` / `COMMIT`, and records `StorageError('unknown-state')` on the backend if a `ROLLBACK` fails.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `SqliteStorageBackend`, and `apply` registering `'sqlite'` |
| [`src/schema.ts`](src/schema.ts) | `STORAGE_SQLITE_SCHEMA_VERSION` (`1`), `JournalMode`, `openDatabase`, and `recordTableName` |
| [`src/unit.ts`](src/unit.ts) | `SqliteKvUnit` prepared statements, transactions, and rollback failure handling |
| [`locale/en.json`](locale/en.json) | English backend metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese backend metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/storage`](../storage/README.md) — `KvFacet`, `KvUnit`, and `StorageError` contracts.
- [`@game-agent/storage-domain`](../storage-domain/README.md) — domain layer routing to `'sqlite'` and serializing writes.
- [`@game-agent/storage-json`](../storage-json/README.md) — alternative human-readable JSON file backend registered as `'json'`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `SqliteStorageBackend` persists opaque JSON rows inside `node:sqlite` for storage consumers outside model prompts, tools, and `SessionSurface`.

#### KV Cache effect

SQLite reads and writes execute purely inside the host storage layer and leave model KV Cache prefixes untouched.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/schema.ts`](src/schema.ts), and [`src/unit.ts`](src/unit.ts):

- `Config.path` is required, and `SqliteKvUnit` does not implement `backupRecord`, so `storage-domain` `invalidRecords: 'backup-and-skip'` falls back to rejecting `invalid-record`.
- Databases carrying any non-zero `PRAGMA user_version` other than `STORAGE_SQLITE_SCHEMA_VERSION` (`1`) are rejected with `version-mismatch` without automatic migration.
- Unsafe non-durable journal modes (`memory` and `off`) are rejected by `Config`; network filesystems incompatible with WAL shared memory must configure `delete`, `truncate`, or `persist`.
- If a transactional `ROLLBACK` fails, the entire `SqliteStorageBackend` enters `unknown-state` and rejects all opens and unit calls until closed and recreated.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
