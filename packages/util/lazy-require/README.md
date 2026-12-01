---
description: "Caller-relative createLazyRequire helper that caches successful CommonJS loads while leaving failed loads retryable."
kind: "package-library"
---

# @game-agent/lazy-require

English | [中文](README.zh.md)

## Summary

`@game-agent/lazy-require` provides `createLazyRequire`, a caller-relative, success-cached loader for optional or native CommonJS dependencies in Node.js Host packages. By wrapping Node's `createRequire(parentURL)`, it resolves dependencies relative to the calling package rather than `@game-agent/lazy-require`, defers loading until first invocation, and caches only successful results so failed loads can be retried after fixing an installation. Use it for platform-specific or heavy optional bindings; it has no kernel plugin interface.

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

Use `@game-agent/lazy-require` (consumed by `@game-agent/api-terminal-controller`, `@game-agent/attachment-local`, `@game-agent/sandbox-windows-acl`, `@game-agent/subprocess-local`, `@game-agent/win32-process`, and `@game-agent/terminal-bash`) when loading optional native or CommonJS modules lazily without paying startup cost on unused code paths. It is a plain utility library with no kernel plugin interface.

### Entry point

Pass a dependency specifier declared in the caller's `package.json` together with `import.meta.url` to `createLazyRequire<T>`, then invoke the returned loader when needed. See [`src/index.ts`](src/index.ts) for the exact signature.

```ts
import { createLazyRequire } from '@game-agent/lazy-require'

const loadSqlite = createLazyRequire<typeof import('node:sqlite')>('node:sqlite', import.meta.url)
const sqlite = loadSqlite()
```

The returned function resolves and caches the module on the first call that succeeds; if `require(specifier)` throws, `loaded` remains `false` so subsequent calls retry loading instead of caching the error.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains caller-relative resolution and failure-safe caching; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`createLazyRequire` calls `createRequire(parentURL)` from `node:module` once at factory creation, pinning module resolution to the caller's package root instead of `@game-agent/lazy-require`. Inside the returned closure, `value = require(specifier) as T` executes before `loaded = true`, guaranteeing that any thrown module-not-found or initialization error skips setting `loaded` and leaves the loader retryable.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `createLazyRequire` helper |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/win32-process`](../../subprocess/win32-process/README.md) — example consumer lazily loading platform-specific native bindings.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/lazy-require` defers Node.js module loading with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/lazy-require` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect Node.js `createRequire` semantics:

- **Node.js and CommonJS-compatible targets only**: Uses `node:module` `createRequire` synchronously; it cannot run in browsers or load ESM-only packages that require top-level `await` evaluation.
- **No automatic unload or reload**: Once a load succeeds, the resolved value stays cached for the process lifetime alongside Node's `require.cache`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
