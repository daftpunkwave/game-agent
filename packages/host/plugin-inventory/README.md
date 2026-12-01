---
description: "Read-only Typert Remote projection (PluginInventoryGateway) reporting live Kernel Loader entries and preset plugin groups."
kind: "package-reference"
---

# @game-agent/host-plugin-inventory

English | [中文](README.zh.md)

## Summary

`@game-agent/host-plugin-inventory` reads live `ctx.loader` entries and optional agent-preset metadata into a read-only `PluginInventorySnapshot`. Exposing `PluginInventoryGateway` over Typert (`./typert`, `./remote`) alongside client-safe DTOs (`./types`), it lets admin or web UIs inspect fiber phases, plugin identities, and preset enablement without modifying kernel state.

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

Choose `@game-agent/host-plugin-inventory` when web consoles or diagnostics need a read-only Remote feed of active kernel loader entries (`list()`). To mutate profile configuration instead, use [`@game-agent/config-editor`](../../boot/config-editor/README.md).

### Minimal configuration

`@game-agent/host-plugin-inventory` exports `PluginInventoryGateway` (`inject = ['loader']`), requires no `Config` fields (`config: {}`), and integrates automatically with [`@game-agent/typert-loader`](../../typert/loader/README.md):

```ts
import PluginInventoryGateway, { readPluginInventory } from '@game-agent/host-plugin-inventory'

ctx.plugin(PluginInventoryGateway)
const snapshot = readPluginInventory(ctx)
```

See [`src/index.ts`](src/index.ts) for `list()` and `readPluginInventory`, and [`src/types.ts`](src/types.ts) for `PluginInventorySnapshot`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`readPluginInventory` walks `ctx.loader.entries()` to map each entry ID (`pluginEntryId`), localized metadata, and `FiberState` phase into `PluginInventoryEntry` items, folding optional `@game-agent/agent-preset-registry` groups when composed. `PluginInventoryGateway` wraps `readPluginInventory` as a read-only Typert Remote `list()` method so browser clients read typed snapshots safely over `@game-agent/api-remote-gateway`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PluginInventoryGateway` Remote service (`list()`) and `readPluginInventory` snapshot builder |
| [`src/types.ts`](src/types.ts) | `PluginEntryId`, `PluginFiberPhase`, `PluginInventoryEntry`, `PluginInventorySnapshot` (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`host/`](../README.md) — group overview of host services.
- [`@game-agent/kernel-loader`](../../kernel/loader/README.md) — `ctx.loader` entry source inspected by the inventory.
- [`@game-agent/typert-loader`](../../typert/loader/README.md) — automatically registers `./typert` / `./remote` metadata on mount.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/host-plugin-inventory` projects read-only loader diagnostics to UI clients and never inserts model prompts or tools.

#### KV Cache effect

This package never enters LLM prompt construction or message history, so it has zero KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Snapshot scope reflects live loader entries without mutation or polling:

- Strictly read-only (`list()`); does not persist edits or trigger plugin reloads (`config-editor` and `hmr` own mutations).
- Requires `ctx.loader` to be mounted; optional preset plugin grouping appears only when `@game-agent/agent-preset-registry` is present.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
