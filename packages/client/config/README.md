---
description: "Types of plugin configuration a host syncs to its browser or Node clients: SyncedConfig, SyncedConfigRef, and the ctx.config lookup declaration."
kind: "package-reference"
---

# @game-agent/client-config

English | [中文](README.zh.md)

## Summary

`@game-agent/client-config` holds the types of plugin configuration that a host syncs to its clients. A plugin declares its `Config` once; its client face receives the top-level `Volatile` fields as a `SyncedConfig<C>` through `apply`, each field a read-only `SyncedConfigRef` that may read `undefined`. The package also declares `ctx.config` (`SyncedConfigService`) for reading another package's synced configuration. Both faces export an `apply` that registers nothing.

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

Import the types when writing the client face of a plugin that reads host-synced configuration.

### When to choose it

Choose it when a plugin's client face must read live host configuration, as the `./client` entry of [`@game-agent/client-connection`](../connection/README.md) reads its `recovery` timing. The host never sends a field marked `role('secret')`, so credentials stay on the host face.

### Minimal configuration

The package takes no configuration and mounting it registers nothing; a client face only imports its types:

```ts
import type { Context } from '@game-agent/kernel'
import type { SyncedConfig } from '@game-agent/client-config/types'
import type { ConnectionConfig } from '../types.ts'

export function apply(ctx: Context, config: SyncedConfig<ConnectionConfig>): void {
  const recovery = config.recovery.get() // undefined when the host did not send the field
}
```

| Entry | Contents |
|---|---|
| `.` | Types re-exported from `./types` and the host `apply` |
| `./types` | `SyncedConfig`, `SyncedConfigRef`, `SyncedConfigValues`, `SyncedConfigService`, and the `ctx.config` declaration |
| `./client` | The same types and the client `apply` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`SyncedConfig<C>` is a mapped type: it keeps the top-level fields of `C` whose type is `Volatile<V>` and maps each one to `SyncedConfigRef<V | undefined>`. A ref combines `Volatile.get()` with the `ObservableSnapshot` contract of [`@game-agent/client-store`](../store/README.md), so a plugin can hand it to code that subscribes to snapshots. Its snapshot keeps its identity until the value changes, every changed field of one update is set before any subscriber runs, and it has no write operation. All imports are type-only, so the package has no runtime dependencies.

### Source map

| File | Role |
|---|---|
| [`src/types.ts`](src/types.ts) | `SyncedConfig`, `SyncedConfigRef`, `SyncedConfigValues`, `SyncedConfigService`, and the `ctx.config` declaration |
| [`src/index.ts`](src/index.ts) | Host face: type re-exports and an `apply` that registers nothing |
| [`src/client/index.ts`](src/client/index.ts) | Client face: type re-exports and an `apply` that registers nothing |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`client/`](../README.md) — group overview of client connections, stores, and uploads.
- [`@game-agent/client-store`](../store/README.md) — the `ObservableSnapshot` contract a synced field implements.
- [`@game-agent/client-connection`](../connection/README.md) — reads its synced `recovery` timing through `SyncedConfig`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/client-config` only declares TypeScript types for client configuration and never reaches model prompts or tools.

#### KV Cache effect

The types are erased at compile time and contribute nothing to model context, so the package has no KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The package defines types only:

- The runtime that implements these types and provides `ctx.config` (`@game-agent/client-modules`, named in the source) is not part of this repository; both `apply` functions register nothing.
- Every synced field may read `undefined`: the host never sends `role('secret')` fields, withholds fields it cannot project, and may send values from a host build that does not match the running client code.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
