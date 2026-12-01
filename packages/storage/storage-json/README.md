---
description: "JSON file KV storage backend (JsonStorageBackend) registering as 'json' on ctx.storage with atomic whole-unit ('single') and per-record ('per-record') layouts."
kind: "package-reference"
---

# @game-agent/storage-json

English | [中文](README.zh.md)

## Summary

`@game-agent/storage-json` registers `JsonStorageBackend` as `'json'` on `ctx.storage` and provides `storage.backend.json`, serving the `kv` facet over pretty-printed JSON files under an explicit `Config.root`. Units requesting `single` layout (default) store `<root>/<name>.json` atomically via temp file, `fsync`, and `rename`. Units requesting `per-record` layout store `<root>/<name>/<table>/<key>.json` plus `global.json`, discard foreign/corrupt records, support `backupRecord`, and migrate compatible legacy `<name>.json` files. `Config.root` is required, and `per-record` keys must match `[a-zA-Z0-9_-]+`.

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

Mount `storage-json` alongside `@game-agent/storage` and point `Config.root` at a dedicated directory (such as `$GAME_AGENT_HOME/storages`), then select `'json'` in `@game-agent/storage-domain`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/storage-json` when human-readable JSON documents or per-record file isolation (including `backupRecord` support for `invalidRecords: 'backup-and-skip'`) are preferred. Choose [`@game-agent/storage-sqlite`](../storage-sqlite/README.md) when consolidating many units and arbitrary record keys into a single SQLite database file.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; `root` is required with no `process.cwd()` fallback in [`src/index.ts`](src/index.ts):

```yaml
- id: storage-json
  name: '@game-agent/storage-json'
  config:
    root: !!js gameAgentHomePath('storages')
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `root` | `string` | required | Base directory holding `<unit>.json` files (`single`) or `<unit>/` directories (`per-record`); created `0o700` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `JsonStorageBackend` validates `UNIT_NAME_RE` and prevents double opens via synchronous `opening` reservation. In `src/single-unit.ts`, `SingleJsonUnit` keeps authoritative unit state in memory, rolls back memory if an atomic write fails, and writes `<root>/<name>.json` via `writeAtomic` in `src/atomic.ts` (temp file `0o600`, `sync`, `rename`, and POSIX `fsyncDirectory`). In `src/per-record-unit.ts`, `PerRecordJsonUnit` holds no in-memory state, validates keys against `/^[a-zA-Z0-9_-]+$/`, treats foreign or unaccepted-version record files as absent, stages `deleteRecords` renames (`*.deleting`) with rollback or `unknown-state` quarantine on failure, implements `backupRecord` (`<key>.json.bak.<YYYYMMDDHHmm>`), and performs one-time legacy `<name>.json` bootstrap when no declared tree exists.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `JsonStorageBackend`, and `apply` registering `'json'` |
| [`src/single-unit.ts`](src/single-unit.ts) | `openSingleUnit` and `SingleJsonUnit` whole-document atomic unit implementation |
| [`src/per-record-unit.ts`](src/per-record-unit.ts) | `openPerRecordUnit`, `PerRecordJsonUnit`, `backupRecord`, and legacy bootstrap |
| [`src/format.ts`](src/format.ts) | Pretty-printed `single` and `per-record` JSON serializers/parsers |
| [`src/atomic.ts`](src/atomic.ts) | `writeAtomic` (temp + fsync + rename) and POSIX `fsyncDirectory` |
| [`locale/en.json`](locale/en.json) | English backend metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese backend metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/storage`](../storage/README.md) — `KvFacet`, `KvUnit`, and `StorageError` contracts.
- [`@game-agent/storage-domain`](../storage-domain/README.md) — domain layer routing to `'json'` and serializing writes.
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.md) — alternative SQLite backend registered as `'sqlite'`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `JsonStorageBackend` persists opaque JSON unit files for storage consumers outside model prompts, tools, and `SessionSurface`.

#### KV Cache effect

File reads and atomic JSON writes occur strictly outside model request surfaces and do not affect KV Cache state.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/atomic.ts`](src/atomic.ts), and [`src/per-record-unit.ts`](src/per-record-unit.ts):

- `Config.root` is required without a default fallback, and each unit assumes single-process last-write-wins access serialized by the caller.
- In `per-record` layout, record keys become path segments and must match `^[a-zA-Z0-9_-]+$`, rejecting other characters; `backupRecord` exists only on `per-record` units, not `single` units.
- `deleteRecords` in `per-record` mode is not crash-atomic across multiple files before resolution; if rollback after a staging error fails, the unit enters `unknown-state`.
- On Windows, `fsyncDirectory` returns immediately as a no-op because `O_RDONLY` directory handles are unsupported.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
