---
description: Provides bounded workspace file reads, directory listings, ripgrep search, and change tracking over Typert.
kind: package-reference
---

# Workspace Files

English | [中文](README.zh.md)

## Summary

`@game-agent/api-workspace-files` serves bounded text and binary reads, directory listings, ripgrep search, and live file metadata to remote clients. Session identity resolves the workspace root without activating an Agent. Preview callers require canonical workspace containment for content, metadata, and watches, while general file reads retain the composed filesystem's existing authority.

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

Mount `WorkspaceFiles` with size and entry bounds matching client viewport and latency requirements.

```ts
import * as workspaceFiles from '@game-agent/api-workspace-files'

app.plugin(workspaceFiles, {
  maxBytes: 2 * 1024 * 1024,
  maxFileBytes: 32 * 1024 * 1024,
  maxLines: 5000,
  maxEntries: 2000,
})
```

### Key Exports and Services

- `WorkspaceFiles` (`ctx.workspaceFiles`): Exposes `read`, `readBytes`, `stat`, `statPreview`, `list`, `search`, `changes`, and `changesPreview` over Typert, parameterized by the header-derived `WorkspaceFileScope`.
- `Config`: Bounds text reads (`maxBytes = 2 MiB`, `maxLines = 5000`), binary reads (`maxFileBytes = 32 MiB`), directory listings (`maxEntries = 2000`), and `search` options.
- `./types`: Shared read/search results, read options, and target-watch frame types.

The [document preview](../../client/ui-sidebar-documentpreview/README.md) enables `workspaceOnly: true` on text and byte reads. It uses `statPreview` for metadata and `changesPreview` for file observation; both reject canonical targets outside the Session workspace. Relative byte assets also check their `baseFile` before resolving the target. Final file symlinks remain refused, and ancestor directory links are resolved before containment is checked. General `read`, `readBytes`, and `stat` calls without the option retain the filesystem provider's read authority, including authorized outside files.

The browser file provider recognizes `?workspaceOnly=1` on Session file resource addresses and selects the confined metadata and watch methods. Confined and general resources never share an observation stream. Each stream ends with its last subscriber or pin, and reconnect restats the file before publishing live metadata.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Source layout</summary>

Read/stat/list handlers live in [src/index.ts](src/index.ts), ripgrep search runs through [src/search.ts](src/search.ts), and VCS/workspace change detection lives in [src/changes.ts](src/changes.ts).

- [src/index.ts](src/index.ts): `WorkspaceFiles` service, bounds enforcement, and file read/list/stat handlers.
- [src/search.ts](src/search.ts): Repository text search powered by `@game-agent/util-ripgrep`.
- [src/changes.ts](src/changes.ts): Changed-file inspection inside the workspace scope.
- [src/types.ts](src/types.ts): Shared `WorkspaceFileScope` and API payload types (`./types`).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [API Package Group](../README.md) — overview of controller and gateway packages.
- [API & SDK Subsystem](../../../docs/subsystems/api-and-sdk.md) — boundary and Typert conventions.

-----

<a id="model-experience"></a>
## Model Experience

#### What the model sees

`WorkspaceFiles` serves UI/client RPC queries outside the model turn; agent tools use the `fs` and `shell` tool packages directly.

#### KV Cache effect

This service does not inject content into model prompts and keeps KV cache stability intact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Text pages exceeding `maxBytes` (`2 MiB`) are refused, not silently shortened; `maxLines` (`5000`) bounds a page and reports EOF separately. Complete binary reads cap at `maxFileBytes` (`32 MiB`), and directory listings report truncation above `maxEntries` (`2000`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

See [docs/subsystems/api-and-sdk.md](../../../docs/subsystems/api-and-sdk.md) and [packages/api/README.md](../README.md) for boundary and Typert conventions.

</details>
