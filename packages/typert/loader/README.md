---
description: "Loader integration plugin that imports ./typert host manifests for mounted plugin entries and explicit packages into ctx.typert."
kind: "package-reference"
---

# @game-agent/typert-loader

English | [中文](README.zh.md)

## Summary

`@game-agent/typert-loader` bridges `@game-agent/kernel-loader` and `@game-agent/typert-registry` by automatically importing `./typert` host artifacts for mounted loader entries and registering their validated `TYPERT` manifests into `ctx.typert`. When a loader entry unmounts, it disposes that package's registration cleanly. Use the `packages` list in `Config` to also register contributors nested inside another plugin whose kernel fibers carry no direct loader entry. Broken explicit packages or malformed manifests fail loudly via `AggregateError` at startup and are contained per package in steady state.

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

Mount `@game-agent/typert-loader` in any loader-driven composition where plugins export `./typert` and expect automatic registration into `ctx.typert`.

### When to choose it

Choose `@game-agent/typert-loader` whenever plugins load through `@game-agent/kernel-loader` (`ctx.baseUrl` must be set). In minimal test contexts without `ctx.loader` or `ctx.baseUrl`, register contributions directly via `ctx.typert.register()` instead.

### Minimal configuration

Mount the plugin in `game-agent.patch.yml`, optionally listing nested packages whose `./typert` manifests are not top-level loader rows:

```yaml
- id: typert-loader
  name: '@game-agent/typert-loader'
  config:
    packages: []
```

Configuration validated by `Config` (`name = 'typert-loader'`, `inject = ['typert', 'loader']`) in [`src/index.ts`](src/index.ts):

| Field | Type | Default | Constraints & Semantics |
|---|---|---|---|
| `packages` | `string[]` | `[]` | Non-empty exact npm package names resolved relative to `ctx.baseUrl` that must export `./typert` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `@game-agent/typert-loader` resolves package roots, validates `TYPERT` manifests, and reconciles loader changes incrementally; setup and config are in [Use this package](#use-this-package).

### Design concept

Because pnpm isolates sibling dependencies, `apply` requires `ctx.baseUrl` and resolves packages through optional `ctx.get('pluginPackages')` or `createRequire(ctx.baseUrl)`. On activation, it seeds a `dirty` set with configured `packages` and every `ctx.loader.entries()` item, then subscribes to `internal/plugin` so subsequent mounts and unmounts queue a microtask flush per entry name. `resolveArtifact` inspects each package's `exports['./typert']` (accepting string or `{ default }` targets, caching misses as `null` for builtins/non-contributors), imports the host face once per process, and validates `TYPERT` via `validateTypertManifest` without triggering lazy `jsonSchema` projection getters (`Object.getOwnPropertyDescriptors`). Startup failures aggregate into an `AggregateError`; steady-state microtask flush errors log per package through `ctx.logger.error`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TYPERT_HOST_EXPORT`, `Config`, `validateTypertManifest`, and incremental `apply` reconciliation |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`typert-loader`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title (plus localized strings in `locale/`) |
| [`tests/loader.spec.ts`](tests/loader.spec.ts) | Integration tests for auto-registration, unmount cleanup, nested `packages`, and error paths |
| [`tests/lazy-info.spec.ts`](tests/lazy-info.spec.ts) | Verification that manifest validation avoids triggering lazy `jsonSchema` projection getters |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [typert/ package group](../README.md) — overview of the Typert protocol, generator, registry, and loader.
- [@game-agent/typert-registry](../registry/README.md) — `ctx.typert` runtime store populated by this plugin.
- [@game-agent/kernel-loader](../../kernel/loader/README.md) — loader service and `internal/plugin` lifecycle events observed here.
- [@game-agent/typert-generator](../generator/README.md) — build-time generator producing the `./typert` host modules imported here.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/typert-loader` automates `ctx.typert` registration for mounted plugin packages and exposes no tools, prompts, or messages to models.

#### KV Cache effect

This package never intercepts or modifies model requests or tool schemas, so it has no effect on KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Caches resolved artifact paths (`artifactPath`, including negative `null` verdicts) and imported `TYPERT` manifest promises permanently per process, so changes to a package's `./typert` export require a process restart.
- Requires `ctx.baseUrl` to be populated on the kernel context; activation throws immediately when no config-tree anchor is set.
- Steady-state incremental failures during `internal/plugin` microtask flushes are logged to `ctx.logger.error` per package rather than rethrown, whereas startup activation failures throw an `AggregateError`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
