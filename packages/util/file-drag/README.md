---
description: "Shared export filename sanitization (resolveDragFileName), browser drag token type, and native DesktopFileDrag handle contracts."
kind: "package-library"
---

# @game-agent/util-file-drag

English | [中文](README.zh.md)

## Summary

`@game-agent/util-file-drag` defines shared file-drag export contracts between browser surfaces and desktop hosts. It exports `FILE_DRAG_TOKEN_TYPE` (`'application/x-game-agent-file'`), branded native handles (`FileDragHandle`, `FileDragRequestId`), the `DesktopFileDrag` / `DesktopFileSource` interfaces (`bytes` or verifiable `resource` requests with no raw filesystem paths), and `resolveDragFileName` for platform-safe filename sanitization. `resolveDragFileName` strips unsafe characters, prefixes Windows reserved device names, derives or reconciles extensions from MIME types via `mime`, and enforces a `255`-byte UTF-8 filename cap.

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

Use `@game-agent/util-file-drag` when Client drag-and-drop surfaces or Desktop main-process drag handlers share transfer token types, byte/resource drag descriptors, or sanitized export filenames. It is a plain contract and helper library with no kernel plugin interface.

### Entry point

Call `resolveDragFileName` with `{ name, mediaType, outputExtension? }` to produce a sanitized filename, and type native drag handlers against `DesktopFileDrag`. See [`src/index.ts`](src/index.ts) for exact type definitions.

```ts
import { FILE_DRAG_TOKEN_TYPE, resolveDragFileName } from '@game-agent/util-file-drag'

const filename = resolveDragFileName({
  name: 'CON:report',
  mediaType: 'text/plain; charset=utf-8',
}) // '_CON_report.txt'
```

`resolveDragFileName` defaults omitted `name` to `'file'`, replaces conflicting extensions when `mime` knows a preferred suffix, and returns a UTF-8-bounded filename without rejecting unknown MIME types.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains filename sanitization rules and handle boundaries; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`resolveDragFileName` sanitizes `[<>:"/\\|?*\x00-\x1f]` to `_` and trims leading/trailing dots and spaces, falling back to `'file'` if empty. It strips MIME parameters before calling `mime.getExtension` and `mime.getAllExtensions`: an explicit `outputExtension` always wins, a missing suffix or known-conflicting suffix adopts the MIME-preferred extension, and unknown MIME types preserve the caller's suffix. Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`9`, `LPT1`–`9` plus superscript variants) receive a leading `_`, and `TextEncoder` caps the extension at `32` UTF-8 bytes and total filename at `255` UTF-8 bytes without splitting multi-byte code points.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `FILE_DRAG_TOKEN_TYPE`, `FileDragHandle`, `FileDragRequestId`, `DragFileName`, `DesktopFileSource`, `DesktopFileDrag`, and `resolveDragFileName` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/brand`](../brand/README.md) — `Branded` type backing `FileDragHandle` and `FileDragRequestId`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-file-drag` handles UI file-drag transfer contracts and filename sanitization with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/util-file-drag` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the browser-safe contract scope:

- **Contracts only for native drag execution**: `DesktopFileDrag` defines the interface only; actual OS drag-out implementation and temporary file cleanup reside in the desktop host process.
- **255-byte UTF-8 path-component cap**: `resolveDragFileName` limits extensions to `32` UTF-8 bytes and total filenames to `255` UTF-8 bytes, without checking full parent-directory `MAX_PATH` limits.
- **Unknown MIME preserves caller suffix**: Unrecognized `mediaType` strings leave the caller's suffix unchanged and append no extension when none was provided.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
