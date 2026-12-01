---
description: "Development-time hot module replacement plugin (@game-agent/kernel-hmr): watches plugin files and config includes, triggers partial reloads or full restarts, and rolls back on failure."
kind: "package-reference"
---

# @game-agent/kernel-hmr

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-hmr` provides the `ctx.hmr` (`Hmr`) development-time hot module replacement service over `@game-agent/kernel-loader` and `@game-agent/kernel-timer`. It watches configured directories via `chokidar`, classifies changed files into framework externals (triggering `loader.exit()`), loaded ESM/CJS plugins (debounced partial reload with rollback on error), and `@game-agent/kernel-include` config files (calling `include.refresh()`). Choose this package for rapid local plugin iteration under Node.js. It strictly requires Node.js `--expose-internals` so `ctx.loader.internal` can inspect and purge the ESM module load cache.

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

Mount `@game-agent/kernel-hmr` in development profiles alongside `@game-agent/kernel-loader` and `@game-agent/kernel-timer` while running Node.js with `--expose-internals`.

### When to choose it

Choose `@game-agent/kernel-hmr` during local plugin or config development when edits should reload affected plugin fibers or config trees without manually restarting the process. Omit it in production deployments where `--expose-internals` is not enabled or dynamic watching is undesirable.

### Minimal configuration

Mount `@game-agent/kernel-hmr` in Kernel YAML with optional watch roots, ignore globs, and debounce delay:

```yaml
- id: hmr
  name: '@game-agent/kernel-hmr'
  config:
    root:
      - '.'
    ignored:
      - '**/node_modules'
      - '**/.*'
      - 'cache'
      - 'data'
    debounce: 100
```

| Field | Type | Default | Description |
|---|---|---|---|
| `base` | `string` | `undefined` | Base directory relative to `ctx.baseUrl` (passed with `ChokidarOptions`) |
| `root` | `string[]` | `['.']` | Watch roots passed to `chokidar.watch()` |
| `ignored` | `string[]` | `['**/node_modules', '**/.*', 'cache', 'data']` | `picomatch` glob patterns excluded from watching |
| `debounce` | `number` | `100` | Debounce delay in milliseconds before running `partialReload()` |

See [`src/index.ts`](src/index.ts) for `Hmr.Config` and `hmr/*` events.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how dependency walking, reload attempts, and rollback work; configuration is covered in [Use this package](#use-this-package).

### Design concept

On startup, `Hmr` walks `process.argv[1]`'s `ModuleJob` graph (`loadDependencies()`) to collect `externals`—files belonging to the worker host itself that trigger `loader.exit()` on change. When `chokidar` reports a change under `watchBaseDir`, files in `loader.internal.loadCache` are stashed and processed by `partialReload()` after `config.debounce` ms. `partialReload()` traces dependents up to loaded `Plugin` entries (`ctx.registry`), purges affected `ModuleLoader` cache entries, re-imports modules, and updates active entries while emitting `hmr/reload` (or `hmr/change` for untracked files). If any reload fails, `handleError()` prints a code frame via `@babel/code-frame` and `Hmr` rolls back cache entries and re-registers prior plugin runtimes.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Hmr` service (`ctx.hmr`), `Hmr.Config`, `chokidar` watcher, partial reload, and rollback |
| [`src/error.ts`](src/error.ts) | `handleError()` formatting esbuild and runtime errors with `@babel/code-frame` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel-loader`](../loader/README.md) — supplies `ctx.loader.internal` (`ModuleLoader`) and `loader.exit()`.
- [`@game-agent/kernel-include`](../include/README.md) — refreshed automatically when watched config files change.
- [`@game-agent/kernel-timer`](../timer/README.md) — supplies `ctx.debounce()` used to coalesce file change bursts.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-hmr` is a development file watcher and plugin reloader with no LLM prompt or tool interface.

#### KV Cache effect

None directly; reloading a prompt- or tool-providing plugin mid-session changes downstream context assembly on the next turn.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect Node.js ESM loader internals and development-only scope:

- **Requires Node.js `--expose-internals`**: Constructing `Hmr` throws `'--expose-internals is required for HMR service'` if `ctx.loader.internal` is unavailable.
- **Framework external changes trigger full exit**: Modifying any file in `process.argv[1]`'s initial dependency tree invokes `loader.exit()` rather than partial reload.
- **Requires `loader` and `timer` services**: `Hmr` declares `@Inject('loader')` and `@Inject('timer')` and cannot start without both services.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
