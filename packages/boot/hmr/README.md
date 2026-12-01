---
description: "Coordinated file-watched module replacement and profile patch reload service (ctx.hmr) requiring Node --expose-internals."
kind: "package-reference"
---

# @game-agent/hmr

English | [中文](README.zh.md)

## Summary

`@game-agent/hmr` provides `ctx.hmr`, serializing live workspace module reloads and exact-path profile configuration watches onto the kernel Loader. Using `chokidar` watchers, disk inode/stat tracking (`ModuleFiles`), and Node package manifest cache invalidation (`PackageManifests`), it swaps changed plugin generations cleanly and emits `hmr/reload` or `hmr/change`.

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

Enable `@game-agent/hmr` in development or interactive daemon profiles that update plugins or `game-agent.patch.yml` without restarting the process. Omit it or set `root: []` (disabling directory scanning while retaining explicit configuration watches) in production CLI runs.

### Minimal configuration

`@game-agent/hmr` defines `HmrConfig` (`Schema` defaults below) in [`src/index.ts`](src/index.ts):

```yaml
- id: hmr
  name: '@game-agent/hmr'
  config:
    root: []
    debounce: 100
```

| Field | Default | Purpose |
|---|---|---|
| `base` | `undefined` (`.`) | Base directory resolved against `ctx.baseUrl` |
| `root` | `['.']` | Watch roots for plugin modules; `[]` disables automatic module directory watches |
| `ignored` | `['**/node_modules', '**/.*', 'cache', 'data']` | Glob patterns excluded from module watching |
| `debounce` | `100` | Debounce window in milliseconds for coalescing file edits |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

On mount, `Hmr` asserts `ctx.loader.internal` (which requires Node `--expose-internals`) and hooks Node's internal module manifest lookups (`PackageManifests`) plus per-file stat identities (`ModuleFiles`) so edited packages re-read updated `package.json` manifests and changed modules. `watchConfig` monitors explicit patch files outside workspace module roots, and `reconcileProfile` coordinates profile-wide entry updates under a serialized reload queue while `handleError` formats source-code frames via `@babel/code-frame`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Hmr` service (`ctx.hmr`), `HmrConfig` schema, `hmr/change`, `hmr/reload`, `reconcileProfile` |
| [`src/module-files.ts`](src/module-files.ts) | `ModuleFiles` tracking disk identities of loaded modules |
| [`src/package-manifest.ts`](src/package-manifest.ts) | `PackageManifests` expiring cached `package.json` lookups |
| [`src/watch-config.ts`](src/watch-config.ts) | `watchConfig` exact-path watcher for profile patches |
| [`src/error.ts`](src/error.ts) | `handleError` formatting reload failures with code frames |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`boot/`](../README.md) — group overview covering app boot and reload orchestration.
- [`@game-agent/kernel-hmr`](../../kernel/hmr/README.md) — kernel-level HMR plugin primitive.
- [`@game-agent/config-editor`](../config-editor/README.md) — coordinates persisted YAML edits with reload reconciliation.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/hmr` manages module reloading and filesystem watchers for plugins without adding model prompts or tools.

#### KV Cache effect

This package never modifies model prompts or turn history directly, leaving KV Cache prefixes intact across reloads.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

HMR hooks depend on Node runtime internals and single-process watch assumptions:

- Constructing `Hmr` throws `--expose-internals is required for HMR service` if `ctx.loader.internal` was not enabled by the launcher.
- `PackageManifests` intercepts internal Node ESM/CJS module bindings and is tightly coupled to the supported Node.js runtime release (`24.22.3+`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
