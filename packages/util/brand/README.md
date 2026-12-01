---
description: "Stateless duplicate-install-safe nominal branding types (Branded, BrandedNumber) and zero-cost helpers (brandString, brandNumber)."
kind: "package-library"
---

# @game-agent/brand

English | [中文](README.zh.md)

## Summary

`@game-agent/brand` provides compile-time-only nominal primitive branding (`Branded`, `BrandedNumber`) and cast helpers (`brandString`, `brandNumber`) so structurally identical strings or numbers cannot be mixed across domain boundaries. Because the package holds no runtime state or unique symbol instances at runtime, duplicate installations across workspace packages produce fully interchangeable types. Comparisons, logging, and JSON serialization keep native string and number behavior with zero runtime overhead.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to use it

Use `@game-agent/brand` whenever defining domain-specific IDs or numeric counters (for example `SessionId`, `ToolCallId`, or `FileDragHandle`) across runtime, API, storage, and client packages. It is a pure type-and-cast library with no runtime validation or kernel plugin interface.

### Entry point

Define a branded alias with `Branded<B>` or `BrandedNumber<B>` and wrap validated values at domain boundaries with `brandString` or `brandNumber`. See [`src/index.ts`](src/index.ts) for exact type definitions.

```ts
import { brandNumber, brandString, type Branded, type BrandedNumber } from '@game-agent/brand'

type SessionId = Branded<'SessionId'>
type SequenceNo = BrandedNumber<'SequenceNo'>

const sessionId = brandString<SessionId>('sess_123')
const seq = brandNumber<SequenceNo>(1)
```

`brandString` and `brandNumber` return the underlying primitive unchanged at runtime; they perform no format validation of their own.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how nominal type safety works without runtime overhead; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`Branded<B>` and `BrandedNumber<B>` intersect `string` or `number` with `{ readonly [BRAND]: B }`, where `BRAND` is a `declare const BRAND: unique symbol` erased completely during TypeScript compilation. Because no runtime symbol property is ever created or checked, values remain plain primitives and two separate package copies in `node_modules` remain compatible.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Branded`, `BrandedNumber`, `brandString`, and `brandNumber` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/util-file-drag`](../file-drag/README.md) — example consumer defining `FileDragHandle` and `FileDragRequestId` brands.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/brand` provides compile-time-only TypeScript nominal branding with no runtime prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/brand` produces no model-facing prompt content or tool schemas.

<a id="dev-note"></a>
## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
