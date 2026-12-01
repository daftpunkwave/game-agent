---
description: "Small zero-dependency kernel utilities (@game-agent/kit): compareCodeUnits ordering, array sets, deep clone/equal, binary conversion, Time formatting, and Volatile snapshots."
kind: "package-library"
---

# @game-agent/kit

English | [中文](README.zh.md)

## Summary

`@game-agent/kit` is a zero-dependency TypeScript utility library used by `@game-agent/kernel`, `@game-agent/schema`, and downstream workspace packages. It provides deterministic UTF-16 code-unit string ordering (`compareCodeUnits`), array set operations, case and string helpers, binary/hex/base64 conversions, `clone()`/`deepEqual()`, `Time` constants and template formatting, and `Volatile` shared config references. Import `@game-agent/kit` directly whenever kernel-layer helpers are needed without adding third-party dependencies. It exports pure functions and types with no kernel plugin interface.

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

Use `@game-agent/kit` for deterministic sorting (`compareCodeUnits`), deep structural equality (`deepEqual`), volatile config updates, or time/string utilities across `kernel` and capability packages. Never use `localeCompare` for deterministic ordering in this repository; always use `compareCodeUnits`.

### Entry point

Import the helpers directly from `@game-agent/kit`. See [`src/index.ts`](src/index.ts) for every re-exported module.

```ts
import { compareCodeUnits, deepEqual, createVolatile } from '@game-agent/kit'

const sorted = ['b', 'a'].sort(compareCodeUnits)
const same = deepEqual({ x: 1 }, { x: 1 })
const ref = createVolatile({ limit: 10 })
```

All helpers are synchronous pure functions or lightweight containers; invalid inputs throw standard JavaScript `TypeError` or `RangeError` where checked (for example non-string arguments in `compareCodeUnits`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section summarizes the utility modules re-exported from `@game-agent/kit`; usage is covered in [Use this package](#use-this-package).

### Design concept

`@game-agent/kit` groups seven focused modules under `src/index.ts` with zero external runtime or peer dependencies so every layer in `packages/` can import it safely. `order.ts` enforces the repository's canonical UTF-16 code-unit comparison (`a < b ? -1 : a > b ? 1 : 0`). `volatile.ts` wraps mutable config subtrees behind frozen recursive snapshots (`Volatile<T>`) backed by a private `write` symbol (`Symbol.for('kit.volatile.write')`) so `@game-agent/kernel-loader` can commit volatile config changes in place without remounting plugin fibers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting all seven utility modules |
| [`src/order.ts`](src/order.ts) | `compareCodeUnits()` canonical UTF-16 string comparator |
| [`src/array.ts`](src/array.ts) | `contain`, `intersection`, `difference`, `union`, `deduplicate`, `remove`, `makeArray` |
| [`src/misc.ts`](src/misc.ts) | `Dict`, `Awaitable`, `isNullable`, `isPlainObject`, `pick`, `omit`, `mapValues`, `defineProperty` |
| [`src/string.ts`](src/string.ts) | `capitalize`, `camelCase`, `paramCase`, `snakeCase`, `hyphenate`, `trimSlash`, `sanitize` |
| [`src/time.ts`](src/time.ts) | `Time` millisecond constants, `Time.template()`, and duration formatting |
| [`src/types.ts`](src/types.ts) | `is`, `clone`, `deepEqual`, and hex/base64 `ArrayBuffer` conversions |
| [`src/volatile.ts`](src/volatile.ts) | `Volatile`, `createVolatile`, `isVolatile`, `volatileEntries`, and `updateVolatile` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel`](../kernel/README.md) — primary consumer of `kit` type and object helpers.
- [`@game-agent/schema`](../schema/README.md) — pairs with `kit` volatile references and `deepEqual`.
- [`@game-agent/kernel-loader`](../loader/README.md) — uses `volatileEntries` and `updateVolatile` for non-restarting config updates.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through downstream callers: `@game-agent/kit` has no prompt or tool surface, while `compareCodeUnits` is used by `@game-agent/decision`, `@game-agent/gateway`, and `@game-agent/tools` to keep prompt and action ordering deterministic.

#### KV Cache effect

None directly; downstream packages use `compareCodeUnits` to prevent locale-dependent sort drift in tool catalogs and system prompts.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally small scope of `@game-agent/kit`:

- **ASCII/UTF-16 code-unit sort only**: `compareCodeUnits` intentionally ignores locale collation rules to guarantee cross-machine determinism, so it should not be used for human UI collation.
- **No Node-only I/O or process helpers**: Filesystem, proxy, and process utilities belong to `packages/util/*` rather than `@game-agent/kit`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
