---
description: "Persistent append-only 64-item chunked lists with bounded per-append copying and strict Zod JSON checkpoint validation."
kind: "package-library"
---

# @game-agent/chunked-list

English | [中文](README.zh.md)

## Summary

`@game-agent/chunked-list` implements a persistent append-only linked-chunk list (`ChunkedList<T>`) with bounded copying and JSON checkpoint validation. Each `appendChunkedList` call shares older chunks unchanged and copies at most one 64-element node, while `iterateChunkedList` yields stored items in insertion order. `chunkedListSchema` builds a recursive strict Zod schema for persisted checkpoints. Use this library when durable snapshots need structural sharing; it supports append-only growth without random indexing or removal.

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

Use `@game-agent/chunked-list` (consumed by `@game-agent/subagent`) when retaining an immutable, append-only history across async checkpoints without re-copying the full array on every append. It is a plain data-structure library with no kernel plugin interface.

### Entry point

Start from `undefined` for an empty list, append with `appendChunkedList`, iterate with `iterateChunkedList`, and validate persisted JSON nodes with `chunkedListSchema`. See [`src/index.ts`](src/index.ts) for exact signatures.

```ts
import { z } from 'zod'
import { appendChunkedList, chunkedListSchema, iterateChunkedList } from '@game-agent/chunked-list'

const list = appendChunkedList(appendChunkedList(undefined, 'a'), 'b')
const items = [...iterateChunkedList(list)] // ['a', 'b']
const schema = chunkedListSchema(z.string())
const parsed = schema.parse(list)
```

`chunkedListSchema` rejects empty `values` arrays, chunks exceeding `64` items, and unknown object properties; `undefined` represents the empty list outside the non-empty schema.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains chunk layout and traversal complexity; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`ChunkedList<T>` stores the newest chunk (`values` up to `CHUNK_CAPACITY = 64`) and an optional `previous` pointer to older chunks. `appendChunkedList` allocates a new chunk linked via `previous` once the head reaches `64` items, otherwise copying only the current head's `values` array. `iterateChunkedList` collects chunk references in a `N / 64` scratch array, reverses them, and yields items in insertion order in `O(N)` time. `chunkedListSchema` uses `z.lazy` with `.strict()` and `.min(1).max(64)` to validate persisted JSON checkpoints.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ChunkedList`, `appendChunkedList`, `iterateChunkedList`, and `chunkedListSchema` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/deque`](../deque/README.md) — mutable circular queue for FIFO work queues rather than persistent structural sharing.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/chunked-list` is an in-memory and checkpoint persistence data structure with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/chunked-list` emits no model-facing prompt sections or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally minimal immutable chunk structure:

- **Append-only without random access or removal**: `ChunkedList<T>` provides append and forward iteration only; indexing, slicing, and element deletion are unsupported.
- **Fixed 64-item chunk capacity**: `CHUNK_CAPACITY` is hardcoded to `64` and is not configurable per list or schema.
- **Non-empty checkpoint schema**: `chunkedListSchema` validates non-empty `ChunkedList<T>` nodes only; callers must wrap it with `.optional()` when serializing an empty (`undefined`) list.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
