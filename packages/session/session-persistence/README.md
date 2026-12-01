---
description: "Abstract durable session persistence seam (ctx.sessionPersistence) with fail-closed validation and contiguous handle contracts."
kind: "package-reference"
---

# @game-agent/session-persistence

English | [中文](README.zh.md)

## Summary

`@game-agent/session-persistence` defines the `SessionPersistence` service contract (`ctx.sessionPersistence`), decoupling `@game-agent/session` and host controllers from concrete disk backends (`session-persistence-jsonl`, `session-persistence-sqlite`). It specifies append-only `SessionHandle` operations (`create`, `open`, `flush`, `stat`, `list`), shared storage validators (`assertContiguous`, `validateStoredEvents`), and fail-closed version/ownership errors (`SessionFormatUnsupportedError`, `SessionOwnershipLostError`) so foreign logs are refused rather than misread.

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

Depend on `@game-agent/session-persistence` when reading or writing durable session logs via `ctx.sessionPersistence`, or when implementing a new durable backend conforming to its `contract.ts` and `live-write-contract.ts` suites. Profiles must mount a concrete backend (`session-persistence-jsonl` or `session-persistence-sqlite`) at runtime.

### Minimal configuration

`@game-agent/session-persistence` exports the abstract `SessionPersistence` service (`ctx.sessionPersistence`) and validator helpers without taking plugin `Config` fields (`config: {}`):

```ts
import SessionPersistence from '@game-agent/session-persistence'

export default class CustomPersistence extends SessionPersistence {
  // Implement create, open, list, stat, and remove/ownership semantics
}
```

See [`src/index.ts`](src/index.ts) for `SessionPersistence`, [`src/handle.ts`](src/handle.ts) for `SessionHandle`, and [`src/errors.ts`](src/errors.ts) for every failure class.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Keeping contiguity checks (`assertContiguous`), ID validation (`assertStoredId`), version refusal formatting (`sessionFormatVersionRefusal`), and batch materialization (`materializeAppendBatch`, `materializeCreateHeader`) in `storage-contract.ts` guarantees identical fail-closed behavior across JSONL and SQLite backends. Opaque `SessionPersistenceRevision` tokens let query caches detect storage updates cheaply without reading full event files.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Abstract `SessionPersistence` service (`ctx.sessionPersistence`) and barrel exports |
| [`src/handle.ts`](src/handle.ts) | `SessionHandle` open-session read, append, and flush interface |
| [`src/storage-contract.ts`](src/storage-contract.ts) | Shared fail-closed validation, contiguity assertions, and batch materializers |
| [`src/errors.ts`](src/errors.ts) | `SessionPersistenceNotFoundError`, `SessionOwnershipLostError`, `SessionFormatUnsupportedError`, etc. |
| [`src/revision.ts`](src/revision.ts) | Branded `SessionPersistenceRevision` cache invalidation token |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of format, storage, and projection packages.
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.md) — default JSONL filesystem provider.
- [`@game-agent/session-persistence-sqlite`](../session-persistence-sqlite/README.md) — SQLite event-frame backend.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-persistence` owns the storage boundary for durable event logs without emitting prompt sections or model tools.

#### KV Cache effect

This seam defines storage persistence contracts only and introduces zero prompt changes affecting KV Cache hits.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Backend abstraction enforces strict fail-closed and single-writer assumptions:

- Abstract contract only; throws or stays unprovided unless a concrete backend (such as `session-persistence-jsonl` or `session-persistence-sqlite`) is mounted.
- Unknown session format versions or truncated contiguous sequences are rejected explicitly (`SessionFormatUnsupportedError`, `SessionPersistenceCorruptionError`) rather than silently skipped.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
