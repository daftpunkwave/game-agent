---
description: "Plugin loader service (@game-agent/kernel-loader): manages declarative entry trees, plugin module resolution, expression interpolation, volatile updates, and service isolation."
kind: "package-reference"
---

# @game-agent/kernel-loader

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-loader` provides `ctx.loader` (`Loader`), the declarative configuration and plugin-loading runtime for `@game-agent/kernel`. It manages a tree of `Entry` and `EntryGroup` nodes (`EntryTree`), imports plugin modules via `baseUrl`-relative resolution, interpolates `!!js` expressions per entry, applies `.volatile()` updates without remounting fibers, and enforces `isolate` and `intercept` boundaries. Choose this package when booting applications from YAML/JSON entry trees or driving hot reloads. `Loader` is an abstract persistence owner: file-backed persistence belongs to `@game-agent/kernel-include` or a host subclass implementing `commit()`.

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

Mount or subclass `Loader` on a root `@game-agent/kernel` `Context` to install `ctx.loader` and load declarative plugin trees.

### When to choose it

Choose `@game-agent/kernel-loader` when plugins are declared as configuration entries (`EntryOptions`) with dynamic reloading, scoped service isolation, or `!!js` config interpolation rather than hardcoded `ctx.plugin(...)` calls. Pair it with [`@game-agent/kernel-include`](../include/README.md) for YAML/JSON file persistence.

### Minimal configuration

Mount `Loader` with an optional `baseUrl` for resolving relative plugin specifiers:

```yaml
- id: loader
  name: '@game-agent/kernel-loader'
  config:
    baseUrl: 'file:///path/to/profile/'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `baseUrl` | `string` | `undefined` | Base URL written to `ctx.baseUrl` for resolving relative plugin and config paths |

See [`src/index.ts`](src/index.ts) for `Loader.Config`, `Loader.Intercept` (`await?: boolean`), and `loader/*` events.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how entry trees, expression interpolation, isolation, and volatile updates work; usage is covered in [Use this package](#use-this-package).

### Design concept

`Loader` extends `EntryTree` and registers itself on `ctx.loader`. Each `Entry` validates `EntryOptions` (`id`, `name`, `config`, `group`, `disabled`, `inject`, `isolate`, `intercept`), resolves plugin modules via `createResolve(baseUrl)` and `import()`, and installs `internal/config`, `internal/commit`, `internal/update`, and `internal/plugin` hooks. When `equalExceptVolatile` confirms only `.volatile()` paths changed, `Entry` commits updated `Volatile` references in place and emits `loader/volatile-update` without disposing the running fiber; otherwise it runs `loader/patch-context` and remounts or updates the fiber. Service isolation (`isolate`) creates named realms (`LocalRealm`, `GlobalRealm`) so sibling plugin groups can isolate services without mutating parent contexts.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Loader` service (`ctx.loader`), `Config`, `Intercept`, and `loader/*` events |
| [`src/config/tree.ts`](src/config/tree.ts) | `EntryTree` abstract tree, `EntryChange`, and `ModuleNotFoundError` |
| [`src/config/entry.ts`](src/config/entry.ts) | `Entry`, `EntryOptions`, fiber updates, and `volatileEntries()` in-place commit |
| [`src/config/group.ts`](src/config/group.ts) | `EntryGroup` and `Group` plugin for nested entry lists |
| [`src/config/isolate.ts`](src/config/isolate.ts) | `LocalRealm` and `GlobalRealm` service isolation plugin |
| [`src/config/diff.ts`](src/config/diff.ts) | `equalExceptVolatile()` schema-aware config diffing |
| [`src/config/utils.ts`](src/config/utils.ts) | `evaluate()`, `interpolate()`, `isJsExpr()`, `EntryValidationError`, and `SourceLocation` |
| [`src/internal.ts`](src/internal.ts) | `ModuleLoader` wrapper over Node.js `--expose-internals` module cache |
| [`src/resolve.ts`](src/resolve.ts) | `createResolve()` scoped ESM resolver helper |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel`](../kernel/README.md) — underlying `Context`, `Fiber`, and `internal/*` lifecycle hooks.
- [`@game-agent/kernel-include`](../include/README.md) — file-backed `EntryTree` supporting YAML `$include`, patches, and `!!js`.
- [`@game-agent/kernel-hmr`](../hmr/README.md) — uses `ctx.loader.internal` (`ModuleLoader`) for development-time plugin reloads.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-loader` only loads and reloads kernel plugin fibers from configuration trees without generating prompts, messages, or tools.

#### KV Cache effect

None directly, as `Loader` owns no prompt text or model calls (though remounting a prompt-contributing plugin fiber alters downstream prompt assembly).

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect Node.js loader internals and tree-ownership boundaries:

- **HMR module-cache access requires `--expose-internals`**: `ModuleLoader.fromInternal()` returns `undefined` unless Node.js starts with `--expose-internals`, which disables `@game-agent/kernel-hmr` partial reloads.
- **`EntryTree.commit` requires a subclass or `@game-agent/kernel-include`**: Base `Loader` tracks in-memory entry changes; writing changes back to YAML/JSON files requires `Include` or a custom `commit(change)` implementation.
- **`!!js` expressions run via `Function` evaluation**: `evaluate()` executes `JsExpr` expressions against the entry's `ctx` scope (`with (ctx)`), so loaded config trees must be treated as trusted code.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
