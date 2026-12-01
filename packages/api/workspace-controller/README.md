---
description: Exposes Typert commands and feeds for workspace ordering, default initialization, and session pinning.
kind: package-reference
---

# Workspace Controller

English | [中文](README.zh.md)

## Summary

`@game-agent/api-workspace-controller` injects `remoteAccess`, `typert`, and `workspaceRegistry` to mount `WorkspaceController` (`ctx.workspaceController`) plus `DirectoryPickerController` (`ctx.directoryPickerController`), handling workspace lifecycle operations and change feeds.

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

Mount the plugin in host servers that manage multi-workspace state or desktop directory selection.

```ts
import * as workspaceController from '@game-agent/api-workspace-controller'

app.plugin(workspaceController, {
  documentsLookupTimeoutMs: 10_000,
})
```

### Key Exports and Services

- `WorkspaceController` (`ctx.workspaceController`, namespace `'workspace'`): Exposes `create`, `initializeDefault`, `rename`, `delete`, `insertBefore`, `insertSessionBefore`, `archiveSession`, `unarchiveSession`, `pinSession`, and `unpinSession`.
- `DirectoryPickerController` (`ctx.directoryPickerController`): Wraps the `directoryPicker` host service for folder selection prompts.
- `./default-workspace`: Default workspace initialization and path resolution helpers.
- `Config`: `{ documentsDirectory?: string; documentsLookupTimeoutMs?: number }` (default `documentsLookupTimeoutMs = 10000`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Source layout</summary>

Workspace commands, default folder lookup timeouts, feed projections, and directory picking live in dedicated modules inside [src/](src/).

- [src/index.ts](src/index.ts): Plugin configuration and `WorkspaceController` service entrypoint.
- [src/commands.ts](src/commands.ts): Workspace mutation and session ordering command handlers.
- [src/feed.ts](src/feed.ts): Live workspace/session feed projections.
- [src/default-workspace.ts](src/default-workspace.ts): Default workspace setup helpers exported via `./default-workspace`.
- [src/default-directory.ts](src/default-directory.ts): Host documents directory lookup with timeout guard.
- [src/directory-picker.ts](src/directory-picker.ts): `DirectoryPickerController` Typert bridge.
- [src/types.ts](src/types.ts): Shared request and payload types (`./types`).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [API Package Group](../README.md) — overview of controller and gateway packages.
- [API & SDK Subsystem](../../../docs/subsystems/api-and-sdk.md) — Typert namespace conventions.

-----

<a id="model-experience"></a>
## Model Experience

#### What the model sees

Workspaces and pinned sessions organize client UI state; the model only observes the resulting active working directory when executing workspace-scoped tools.

#### KV Cache effect

This controller runs out of band from prompt assembly and adds zero KV cache overhead.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Default directory resolution falls back or times out after `documentsLookupTimeoutMs` (`10000` ms by default) if the host documents lookup stalls.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

See [docs/subsystems/api-and-sdk.md](../../../docs/subsystems/api-and-sdk.md) and [packages/api/README.md](../README.md) for Typert namespace conventions.

</details>
