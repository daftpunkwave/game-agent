---
description: "Zero-dependency circular Deque<T> with amortized constant-time end operations, immediate slot clearing, and sparse storage shrinking."
kind: "package-library"
---

# @game-agent/deque

English | [中文](README.zh.md)

## Summary

`@game-agent/deque` provides a zero-dependency circular `Deque<T>` for queues that retain entries across asynchronous work. `pushBack`, `pushFront`, and `popFront` run in amortized constant time without shifting array elements, while `popFront` immediately clears removed references so garbage collection does not retain completed entries. When live items fall to one quarter of buffer capacity, storage shrinks by half down to the minimum `16`-slot buffer. Use `size` to distinguish an empty deque from a stored `undefined` value.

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

Use `@game-agent/deque` (consumed by `@game-agent/inbox` and `@game-agent/api-*` controllers) for high-churn FIFO queues or work buffers where `Array.prototype.shift()` would copy elements on every dequeue or leak references in sparse arrays. It is a pure data-structure library with no kernel plugin interface.

### Entry point

Instantiate `Deque<T>`, enqueue with `pushBack` or `pushFront`, dequeue with `popFront`, and inspect `size` or reset with `clear`. See [`src/index.ts`](src/index.ts) for exact method contracts.

```ts
import { Deque } from '@game-agent/deque'

const queue = new Deque<string>()
queue.pushBack('first')
queue.pushFront('urgent')

while (queue.size > 0) {
  const item = queue.popFront() // 'urgent', then 'first'
}
```

`popFront` returns `undefined` when `size === 0`; callers whose `T` includes `undefined` must check `queue.size` before popping.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains circular ring indexing and hysteresis resizing; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`Deque<T>` allocates a backing array initialized to `MIN_CAPACITY = 16`, tracking `head` and `count`. `pushBack` and `pushFront` wrap indices around the ring buffer and double capacity when `count === buffer.length`. `popFront` reads `buffer[head]`, overwrites the slot with `undefined` to release references immediately, advances `head`, and calls `compact()`, which resets `head = 0` when empty or halves capacity (down to `MIN_CAPACITY`) once `count <= buffer.length / 4`. `clear()` replaces the backing buffer with a fresh `16`-slot array.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Deque` class (`size`, `pushBack`, `pushFront`, `popFront`, `clear`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/inbox`](../../protocol/inbox/README.md) — cursor-addressed bounded `EventInbox` backed by `Deque`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/deque` is an in-memory queue data structure with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/deque` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the minimal queue API surface:

- **Front-only dequeue**: `Deque<T>` provides `pushBack`, `pushFront`, `popFront`, and `clear`; `popBack`, `peek`, random indexing, and iteration protocols are not implemented.
- **Minimum 16-slot backing array**: Even an empty or cleared `Deque` retains a `16`-element backing array (`MIN_CAPACITY`).
- **No `undefined` sentinel distinction**: `popFront()` returns `undefined` when empty, requiring callers storing `undefined` elements to inspect `size`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
