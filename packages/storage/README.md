---
description: "The storage package group: storage hub registry (ctx.storage), schema-validated KV domains (ctx.storageDomain), and JSON and SQLite backends."
kind: "package-group"
---

# storage/ — Storage Hub, Domains, and Backends

English | [中文](README.zh.md)

## Summary

The `storage` group separates storage medium backends from schema-validated domain semantics. `@game-agent/storage` hosts `ctx.storage` (`Storage`), a named `BackendRegistry` and mounted data-form table that performs no I/O itself. `@game-agent/storage-domain` mounts the `domain` form (`ctx.storage.domain` / `ctx.storageDomain`) with Zod record schemas, synchronous memory reads, serialized write chains, and `domain/changed` events. `@game-agent/storage-json` and `@game-agent/storage-sqlite` provide atomic JSON file/per-record and `node:sqlite` KV backends respectively.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Mount `@game-agent/storage`, at least one backend (`@game-agent/storage-json` or `@game-agent/storage-sqlite`), and `@game-agent/storage-domain` configured with `backend` and optional per-domain `routes`:

| Package | Entry / `ctx` key | Role |
|---|---|---|
| [`storage/`](storage/README.md) | `ctx.storage` (`Storage`) | Named backend registry, data-form mount table, `KvFacet` / `KvUnit` contracts, and `StorageError` |
| [`storage-domain/`](storage-domain/README.md) | `ctx.storage.domain`, `ctx.storageDomain` | `defineDomain` specs, Zod validation, per-domain write chains, and `domain/changed` events |
| [`storage-json/`](storage-json/README.md) | `storage-json` (`JsonStorageBackend`) | Pretty-printed `single` and `per-record` JSON file KV store registered as `'json'` |
| [`storage-sqlite/`](storage-sqlite/README.md) | `storage-sqlite` (`SqliteStorageBackend`) | `node:sqlite` `DatabaseSync` KV backend registered as `'sqlite'` |

<a id="related-documentation"></a>
## Related documentation

- [API, SDK, Host, Boot, and Bundles](../../docs/subsystems/api-and-sdk.md) — cross-package view of storage, settings, and profile composition.
- [`@game-agent/workspace`](../workspace/workspace/README.md) — durable `workspace` domain consumer built on `ctx.storageDomain`.
- [`@game-agent/session-projection-cache`](../session/session-projection-cache/README.md) — `per-record` `session_projcache` domain consumer using `invalidRecords: 'backup-and-skip'`.

<a id="dev-note"></a>
## Dev Note

None.
