---
description: "Domain data form (ctx.storage.domain / ctx.storageDomain) providing Zod-validated KV tables and globals, serialized write chains, backend routing, and domain/changed events."
kind: "package-reference"
---

# @game-agent/storage-domain

English | [中文](README.zh.md)

## Summary

`@game-agent/storage-domain` mounts `DomainFacility` on both `ctx.storage.domain` and `ctx.storageDomain` to give domain owners schema-validated, change-emitting KV stores over `@game-agent/storage` backends. Callers declare specs via `defineDomain` and `domainTable` using Zod schemas. `open(spec)` validates stored records at startup, serves synchronous reads from memory, serializes every `put`, `update`, `delete`, `deleteMany`, and `global.set` on a per-domain write chain, awaits backend durability before mutating memory, and emits `domain/changed`. `Config.backend` is required, and each domain allows only one open handle at a time.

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

Mount `storage-domain` after `@game-agent/storage` and your configured backends (`json` or `sqlite`), then declare specs with `defineDomain` and open handles via `ctx.storageDomain.open(spec)` (closing them in your own `ctx.effect` disposer).

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/storage-domain` for all application and service KV state instead of calling `ctx.storage.backend` directly. Use `@game-agent/session-persistence` for append-only session logs rather than `storage-domain`.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; `backend` is required with no default in [`src/index.ts`](src/index.ts):

```yaml
- id: storage-domain
  name: '@game-agent/storage-domain'
  config:
    backend: json
    routes: {}
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `backend` | `string` | required | Default backend name for domains not listed in `routes` |
| `routes` | `Record<string, string>` | `{}` | Optional per-domain `domainName -> backendName` route overrides |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `apply(ctx, config)` computes all unique backend names from `config.backend` and `config.routes`, waits on their `storageBackendServiceKey(name)` dependencies via `ctx.inject`, mounts `DomainFacility` on `ctx.storage.mount('domain', facility)`, and provides `ctx.storageDomain`. In `src/spec.ts`, `defineDomain` checks `UNIT_NAME_RE` on domain/table names and rejects global schemas accepting `null` (which backends use as the unwritten sentinel). During `open(spec)`, `DomainFacility` reserves the domain name (`already-open`), opens the `kv` unit, parses every stored record with Zod (moving corrupt records aside when `invalidRecords === 'backup-and-skip'` and `unit.backupRecord` exists), and constructs `DomainImpl` (`src/domain.ts`). All writes queue on `DomainImpl.chain` so durability completes before memory updates and `domain/changed` emissions; an `unknown-state` backend error quarantines reads and writes until `close()`.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `DomainFacility` (`ctx.storageDomain` / `ctx.storage.domain`), and `apply` |
| [`src/domain.ts`](src/domain.ts) | `DomainImpl`, `KvTable`, `DomainGlobal`, single write chain, and `unknown-state` quarantine |
| [`src/spec.ts`](src/spec.ts) | `defineDomain`, `domainTable`, `descriptorOf`, and typed spec projections |
| [`src/events.ts`](src/events.ts) | `DomainChanged` union and `'domain/changed'` kernel event declaration |
| [`src/error.ts`](src/error.ts) | `DomainErrorCode`, `InvalidRecordDetail`, and `DomainError` |
| [`locale/en.json`](locale/en.json) | English service metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese service metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/storage`](../storage/README.md) — storage hub (`ctx.storage`), `KvUnit`, and `StorageError`.
- [`@game-agent/storage-json`](../storage-json/README.md) — `'json'` backend supporting `per-record` `backupRecord`.
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.md) — `'sqlite'` backend for single-database KV units.
- [`@game-agent/workspace`](../../workspace/workspace/README.md) — reference consumer defining `workspaceDomainSpec`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `storage-domain` manages host-side KV state and `domain/changed` notifications outside model prompts, tools, and `SessionSurface`.

#### KV Cache effect

Reads, writes, and `domain/changed` events stay strictly within host storage and never alter model prompts or KV Cache state.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/spec.ts`](src/spec.ts), and [`src/domain.ts`](src/domain.ts):

- `Config.backend` is required with no default, and activation waits on `storageBackendServiceKey(name)` for `backend` and every route in `routes`.
- A domain spec supports only one open `Domain` handle per facility at a time (`already-open`), and `defineDomain` forbids global schemas that accept `null`.
- `invalidRecords: 'backup-and-skip'` only rescues invalid table records when the underlying `KvUnit` implements `backupRecord` (available in `per-record` JSON, not in `single` JSON or SQLite); invalid `global` values always reject with `invalid-record`.
- If a backend fails a write with `StorageError('unknown-state')`, the open domain enters quarantine and rejects all synchronous reads and subsequent writes until `close()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
