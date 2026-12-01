---
description: "Declarative SchemaCore library (@game-agent/schema): validates, defaults, serializes, and describes plugin configurations with Standard Schema and Volatile support."
kind: "package-library"
---

# @game-agent/schema

English | [中文](README.zh.md)

## Summary

`@game-agent/schema` provides the declarative `Schema` (`SchemaCore`) builder and validator used across **game-agent** plugins to define `Config` contracts. It validates objects, primitives, unions, intersections, tuples, dictionaries, and recursive `lazy()` schemas while applying `.default()`, `.required()`, `.volatile()`, `.role()`, and UI metadata. It also implements `@standard-schema/spec` (`~standard`) so `@game-agent/kernel` executes `Config` validation automatically. Use this library when defining plugin `Config` schemas; it is a pure module library with no kernel plugin entry.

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

Use `@game-agent/schema` whenever declaring `static Config` or `export const Config` on a Kernel plugin so `@game-agent/kernel`, `@game-agent/kernel-loader`, and configuration UIs get validation, defaults, `simplify()` round-tripping, and `.volatile()` live-update support.

### Entry point

Import the default `Schema` constructor (conventionally aliased `z`) and call it as a function or via builder methods. See [`src/index.ts`](src/index.ts) for every builder and option.

```ts
import z from '@game-agent/schema'

export const Config = z.object({
  retries: z.natural().default(3),
  endpoint: z.string().required().volatile(),
})

const parsed = Config({ endpoint: 'https://example.test' })
```

Calling the compiled schema returns the validated value with defaults materialized, or throws `Schema.ValidationError` (with `ValidationError.is(err)` detection) on invalid input.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `SchemaCore` builds, validates, and simplifies configuration values; usage is covered in [Use this package](#use-this-package).

### Design concept

`Schema` attaches metadata (`SchemaCore.Meta`), custom resolvers (`Schema.extend()`), JSON serialization (`toJSON()`), `simplify()` for stripping defaulted values back to raw config, and Standard Schema V1 (`~standard` with `vendor: 'schemacore'`) onto callable schema functions. During validation, `Schema.resolve()` clones inputs where needed, fills missing fields from `meta.default`, wraps `.volatile()` nodes in `createVolatile()` references from `@game-agent/kit`, and supports `autofix` to prune invalid properties without throwing when requested.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Schema` (`SchemaCore`), `ValidationError`, built-in types, `simplify()`, and `~standard` adapter |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel`](../kernel/README.md) — invokes `~standard` schema validation in `resolveConfig()`.
- [`@game-agent/kernel-loader`](../loader/README.md) — detects `vendor === 'schemacore'` for diffing, `simplify()`, and volatile updates.
- [`@game-agent/kit`](../kit/README.md) — supplies `createVolatile`, `clone`, and `deepEqual` used by `Schema`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/schema` validates plugin configuration objects and has no LLM prompt or tool-calling surface (model-facing tool parameter schemas live in `@game-agent/tools`).

#### KV Cache effect

None, as `@game-agent/schema` emits no model messages, prompt sections, or tool declarations.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect its role as a plugin-configuration schema library:

- **Not for LLM tool JSON Schemas**: Tool parameter and output validation uses `@game-agent/tools` (`defineTool`) and `validateJson` rather than `@game-agent/schema`.
- **Single-file schema core**: All built-in resolvers live in [`src/index.ts`](src/index.ts); custom types require `Schema.extend(type, resolve)`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
