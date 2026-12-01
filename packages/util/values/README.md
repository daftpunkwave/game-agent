---
description: "Duplicate-install-safe JSON validation and snapshotting, deepFreeze, WeakMapWithValues, assertNever, and lazy streaming PartialArguments views."
kind: "package-library"
---

# @game-agent/util-values

English | [中文](README.zh.md)

## Summary

`@game-agent/util-values` provides duplicate-install-safe JSON, immutability, and streaming tool-argument helpers shared across **game-agent**. `snapshotJsonValue` and `isJsonValue` validate lossless JSON across realms (rejecting `-0`, cycles, non-finite numbers, and non-plain prototypes), `deepEqualJson` compares JSON trees structurally, `deepFreeze` freezes graphs while leaving `AbortSignal` mutable, `WeakMapWithValues` pairs weak keys with a strongly retained iterable `Set`, and `assertNever` enforces exhaustive union switches. `PartialArguments` lazily scans streaming or parsed JSON tool-call objects without re-scanning answered fields.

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

Use `@game-agent/util-values` (consumed across `@game-agent/agent`, `@game-agent/agent-loop`, `@game-agent/session`, `@game-agent/session-format`, `@game-agent/llm`, `@game-agent/tools`, `@game-agent/sandbox`, and `@game-agent/api-*`) whenever validating or snapshotting JSON payloads, deep-freezing state, tracking weak-keyed entries, or lazily reading streaming tool-call arguments. It is a plain utility library with no kernel plugin interface.

### Entry point

Import value helpers or `PartialArguments` directly from `@game-agent/util-values`. See [`src/index.ts`](src/index.ts) and [`src/partial-json.ts`](src/partial-json.ts) for full contracts.

```ts
import { PartialArguments, deepFreeze, snapshotJsonValue } from '@game-agent/util-values'

const snap = snapshotJsonValue({ count: 3, tags: ['a'] })
if (snap !== undefined) deepFreeze(snap)

const args = PartialArguments.fromText('{"command":"ls","timeoutMs":5000}')
const cmd = args.text('command') // 'ls'
```

`snapshotJsonValue` returns `undefined` if any nested value cannot round-trip losslessly through JSON; `PartialArguments` readers are total and return `undefined` or `false` for absent or differently typed fields without throwing.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains iterative JSON walking, cross-realm prototype checks, and lazy streaming scans; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`walkJsonValue` runs an explicit frame stack (`JsonWalkFrame[]`) instead of recursion, inspecting intrinsic `Array.prototype` and `Object.prototype` constructors via `Function.prototype.toString` so cross-realm objects validate safely while subclasses, custom `toJSON`/non-enumerable/symbol properties, sparse arrays, cycles, and `-0` are rejected. `deepFreeze` likewise walks iteratively and skips `AbortSignal` nodes so frozen config objects remain cancellable. `PartialArguments` maintains a single-pass top-level JSON object scanner (`Mode` state machine) over appended text chunks or parsed objects (`fromObject`), scanning only as far as a caller's read asks and recording answered reads (`LengthReadOptions` `step`/`offset`) to report UI deltas cleanly.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `JsonValue`, `assertNever`, `snapshotJsonValue`, `isJsonValue`, `deepEqualJson`, `deepFreeze`, `WeakMapWithValues`, and `PartialArguments` re-export |
| [`src/partial-json.ts`](src/partial-json.ts) | Lazy streaming `PartialArguments` scanner and `LengthReadOptions` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/session-format`](../../session/session-format/README.md) — durable session records using lossless JSON value helpers.
- [`@game-agent/agent-loop`](../../core/agent-loop/README.md) — runtime consuming `PartialArguments` and value primitives.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/agent-loop` and tool-display surfaces, `PartialArguments` extracts incremental top-level fields from streaming LLM tool-call JSON arguments for live UI display without modifying model prompts or tool schemas.

#### KV Cache effect

None, as `@game-agent/util-values` reads and validates JSON values without constructing system-prompt prefixes or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect strict lossless JSON and top-level partial scanning:

- **Top-level object scanning only in `PartialArguments`**: `PartialArguments` extracts top-level keys of a JSON object; nested object paths are treated as raw `value` reads once complete rather than partially streamed sub-objects.
- **Strict lossless JSON rules**: `snapshotJsonValue` and `isJsonValue` reject `-0`, `NaN`/`Infinity`, non-plain class instances, sparse arrays, symbol keys, and non-enumerable properties.
- **Manual lifecycle cleanup for `WeakMapWithValues`**: Each associated `Value` is strongly retained in `values` and must belong to one key; callers must call `delete()` or `clear()` explicitly.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
