---
description: "Unified permission presets (ctx.permissionPresets) coordinating sandbox-mode and approval-policy knobs in sessions."
kind: "package-reference"
---

# @game-agent/permission-presets

English | [中文](README.zh.md)

## Summary

`@game-agent/permission-presets` provides `ctx.permissionPresets` (`PermissionPresetService`), bundling sandbox confinement (`ctx.sandboxPolicy`) and user approval (`ctx.approval`) into product-level presets (`workspace-write` and `danger-full-access`). It persists selections per session via durable session projections, guards reserved `custom` and `auto` preset names, and exposes catalog changes (`permission-presets/catalog-changed`) over Typert (`./typert`, `./remote`).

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

Mount `@game-agent/permission-presets` whenever a product UI offers a single permissions selector (for example sandboxed workspace editing vs unrestricted full access) instead of asking users to tune `ctx.sandboxPolicy` and `ctx.approval` separately.

### Minimal configuration

`@game-agent/permission-presets` injects `['shell', 'approval', 'sessions', 'agents', 'sessionProjections']` and defines configurable `presets` in [`src/index.ts`](src/index.ts):

```yaml
- id: permission-presets
  name: '@game-agent/permission-presets'
  config: {}
```

| Field | Default | Purpose |
|---|---|---|
| `presets` | `{ 'workspace-write': ..., 'danger-full-access': ... }` | Map of selectable preset IDs to sandbox/approval knob bundles (`custom` and `auto` reserved) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

When a user switches presets via `setPreset` or `set`, `PermissionPresetService` records the chosen preset event and updates any differing sandbox or approval knobs through their authoritative setters rather than duplicating enforcement. Client packages read the same projection types cleanly through the `./client` and `./types` faces without importing host runtime modules.

During fresh Agent setup, `setInitial` pins a requested preset and both knobs before the host initializes any missing permission facts.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PermissionPresetService` (`ctx.permissionPresets`), `Config`, and preset/knob synchronization |
| [`src/types.ts`](src/types.ts) | Pure `PresetOption`, `PermissionCatalog`, `PermissionSelection`, and `permission-presets/catalog-changed` |
| [`src/client.ts`](src/client.ts) | Client-namespace re-export of `./types` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of human interaction and permission controls.
- [`@game-agent/user-approval`](../user-approval/README.md) — underlying approval policy knob controlled by presets.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — underlying per-session sandbox mode policy.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, because switching a permission preset updates session sandbox and approval modes surfaced in downstream `sandboxPolicy` and `approval` flows; `@game-agent/permission-presets` emits no extra prompt sections itself.

#### KV Cache effect

This package contributes no direct prompt text or tool schemas, keeping KV Cache prefixes unaffected until underlying execution policies change.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Preset validation and knob coordination require the full permission stack:

- Configuring a preset named `custom` fails load validation because `CUSTOM_PRESET` (`'custom'`) and `AUTO_PRESET` (`'auto'`) are reserved identifiers.
- Requires `shell`, `approval`, `sessions`, `agents`, and `sessionProjections` to be composed in the host tree.
- Preset lookup accepts only own keys from the configured table, so inherited property names are rejected before a session event is written.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
