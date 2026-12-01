---
description: "Storage hub service (ctx.storage) defining the named BackendRegistry, mounted StorageForms table, KvFacet/KvUnit contracts, and StorageError codes."
kind: "package-reference"
---

# @game-agent/storage

English | [中文](README.zh.md)

## Summary

`@game-agent/storage` mounts the `Storage` hub (`ctx.storage`), separating storage media from consumer-facing data forms. Backends register by name on `ctx.storage.backend` (`BackendRegistry`) and provide `storageBackendServiceKey(name)` lifecycle services, while data-form facilities mount onto `ctx.storage.mount(form, facility)` (such as `ctx.storage.domain`). The package defines `UNIT_NAME_RE`, `StorageError`, and the `StorageBackend` / `KvFacet` / `KvUnit` contracts. The hub performs zero I/O itself, so reads or writes require both a mounted backend and a data form.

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

Mount `Storage` alongside a backend plugin (`@game-agent/storage-json` or `@game-agent/storage-sqlite`) and a data form (`@game-agent/storage-domain`), or depend directly on `@game-agent/storage` when implementing a custom `StorageBackend`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/storage` when registering a new storage backend, defining a new `StorageForms` data-form seam, or routing domains across named backends. Application and domain consumers should use [`@game-agent/storage-domain`](../storage-domain/README.md) (`ctx.storageDomain` / `ctx.storage.domain`) instead of accessing `KvUnit` directly.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml` (or `ctx.plugin(Storage)`); [`src/index.ts`](src/index.ts) declares no `Config` schema:

```yaml
- id: storage
  name: '@game-agent/storage'
```

Core exported contracts:

- `Storage` (`ctx.storage`): exposes `backend` (`BackendRegistry`), `mount(form, facility)`, `form(form)`, and `domain` getter.
- `storageBackendServiceKey(name)`: returns `storage.backend.<name>` so data forms can `ctx.inject` named backends without activation races.
- `UNIT_NAME_RE` (`/^[a-z][a-z0-9_]*$/`): allowed identifier format for unit and table names across filenames and SQL identifiers.
- `StorageError` (`StorageErrorCode`): `'backend-not-found' | 'form-not-mounted' | 'duplicate-backend' | 'duplicate-mount' | 'version-mismatch' | 'malformed-medium' | 'unknown-state' | 'closed'`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts` and `src/registry.ts`, `Storage` maintains two effect-managed tables: `BackendRegistry` (`name -> StorageBackend`) and mounted `StorageForms` (`form -> facility`). Disposers use identity checks (`if (map.get(key) === instance)`) so stale teardown callbacks never unregister a reloaded successor, while backend plugins own closing their underlying medium after unregistering. In `src/backend.ts`, `StorageBackend` exposes optional facets (`kv?: KvFacet`), and `KvUnit` defines `loadAll`, `putRecord`, `deleteRecord`, `deleteRecords`, optional `backupRecord`, `setGlobal`, and `close` with explicit `unknown-state` quarantine semantics for partial batch failures.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Storage` service (`ctx.storage`), `StorageForms`, and `storageBackendServiceKey` |
| [`src/registry.ts`](src/registry.ts) | `BackendRegistry` (`register`, `get`, `names`) with stale-disposer protection |
| [`src/backend.ts`](src/backend.ts) | `UNIT_NAME_RE`, `StorageBackend`, `KvFacet`, `KvUnitDescriptor`, and `KvUnit` contracts |
| [`src/error.ts`](src/error.ts) | `StorageErrorCode` and `StorageError` |
| [`locale/en.json`](locale/en.json) | English service metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese service metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/storage-domain`](../storage-domain/README.md) — `domain` data-form facility (`ctx.storage.domain`) built on `ctx.storage`.
- [`@game-agent/storage-json`](../storage-json/README.md) — JSON file `StorageBackend` registering as `'json'`.
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.md) — SQLite `StorageBackend` registering as `'sqlite'`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `Storage` is an in-memory hub registry for storage backends and data forms and never injects prompts, tools, or `SessionSurface` nodes.

#### KV Cache effect

This package never builds or alters model requests, leaving model KV Cache state unaffected.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/backend.ts`](src/backend.ts), and [`src/registry.ts`](src/registry.ts):

- `Storage` performs no persistence I/O on its own; mounting it without backend and data-form plugins provides no readable or writable storage.
- Accessing `ctx.storage.domain` or `ctx.storage.form(...)` before a form mounts throws `StorageError('form-not-mounted')`.
- `StorageBackend` currently defines only the optional `kv` facet (`KvFacet`), and `KvUnit` explicitly requires callers (such as `storage-domain`) to serialize concurrent writes rather than queueing writes at the unit contract level.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
