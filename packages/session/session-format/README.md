---
description: "Pure streaming adjacent Session format migration engine, lossless JSON boundary guards, and catalog builder."
kind: "package-library"
---

# @game-agent/session-format

English | [中文](README.zh.md)

## Summary

`@game-agent/session-format` provides the pure, filesystem-free streaming engine that drives Session artifact upgrades across released format versions. It defines `defineSessionFormatMigration`, `createSessionFormatChain`, and `createSessionFormatCatalog`, validates headers and JSON boundaries (`snapshotSessionFormatHeader`, `sessionFormatSafeInteger`), names canonical versioned log files (`sessionFormatLogFilename`), and throws typed `SessionFormatError` / `SessionFormatUnsupportedMigrationError` on malformed or unrecoverable data.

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

Use `@game-agent/session-format` inside version-specific migration packages (`@game-agent/session-format-v0-to-v1`..`v3-to-v4`), static format catalogs (`@game-agent/session-format-catalog`), and persistence backends implementing fail-closed historical upgrades. It is a pure library with no kernel plugin interface or direct Node I/O.

### Entry point

Define migrations or compose ordered chains from [`src/index.ts`](src/index.ts):

```ts
import { createSessionFormatCatalog, createSessionFormatChain } from '@game-agent/session-format'

const chain = createSessionFormatChain({ targetVersion: 4, migrations: [...] })
const catalog = createSessionFormatCatalog({ currentVersion: 4, codecs: [...], migrations: [...] })
```

`catalog.restore(...)` upgrades adjacent codec steps cleanly to the target version, rejecting broken gaps or unconvertible payloads with `SessionFormatError` or `SessionFormatUnsupportedMigrationError`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Instead of jumping directly from every historical format `vN` to the latest schema, `@game-agent/session-format` chains immutable adjacent migrations (`v0→v1→v2→v3→v4`) over streaming event collectors (`SessionFormatEventCollector`) so released historical codecs stay frozen and independently testable. Lossless value snapshotters (`json.ts`) prevent shared mutable references or unsafe numbers from slipping past the durable boundary.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting chain, catalog, context, filename, json, and type modules |
| [`src/chain.ts`](src/chain.ts) | `defineSessionFormatMigration` and ordered adjacent migration `createSessionFormatChain` |
| [`src/catalog.ts`](src/catalog.ts) | `createSessionFormatCatalog` codec selection and restore orchestration |
| [`src/json.ts`](src/json.ts) | Strict lossless JSON, safe integer, and header inspection helpers |
| [`src/filename.ts`](src/filename.ts) | Canonical `session[.vN].jsonl` log filename builder and parser |
| [`src/context.ts`](src/context.ts) | `SessionFormatEventCollector` streaming output collector |
| [`src/error.ts`](src/error.ts) | `SessionFormatError` and `SessionFormatUnsupportedMigrationError` |
| [`src/types.ts`](src/types.ts) | `SessionFormatHeader`, `SessionFormatEvent`, `SessionFormatCodec`, and migration contracts |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and migration packages.
- [`@game-agent/session-format-catalog`](../session-format-catalog/README.md) — pre-assembled first-party migration catalog.
- [`@game-agent/session-format-v0-to-v1`](../session-format-v0-to-v1/README.md) — first adjacent codec/migration step built on this engine.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-format` executes offline/storage format migrations over stored JSON structures and exposes no model prompts or tools.

#### KV Cache effect

This library only operates on stored session artifacts during decode/migration and has zero effect on model KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Format upgrade correctness requires contiguous adjacent migrations and lossless payloads:

- Restoring an older artifact requires an unbroken adjacent migration path (`from → from+1 → ... → target`); missing hops fail with `SessionFormatUnsupportedMigrationError`.
- Performs pure in-memory/streaming transforms without managing file handles, directory leases, or Zstandard frames (`@game-agent/session-persistence-jsonl` owns disk layout).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
