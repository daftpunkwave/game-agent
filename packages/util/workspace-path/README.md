---
description: "Browser-safe POSIX/Windows workspace path helpers, game-agent-resource://file/ URI grammar, and authenticated file media URLs."
kind: "package-library"
---

# @game-agent/util-workspace-path

English | [中文](README.zh.md)

## Summary

`@game-agent/util-workspace-path` provides browser-safe Workspace path, display, and resource-address helpers that run without Node.js `node:path` or filesystem access. It classifies POSIX, Windows drive, and UNC paths (`isAbsoluteWorkspacePath`), resolves relative paths against a session `cwd` (`resolveWorkspacePath`), formats display labels (`abbreviateHomePath`, `workspaceTitleOf`, `pathPartsOf`, `relativizeToCwd`), builds authenticated media route URLs (`fileMediaUrl`), and constructs or parses `game-agent-resource://file/…` URIs (`sessionFileAddress`, `absoluteFileAddress`, `parseFileAddress`, `fileAddressFor`).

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

Use `@game-agent/util-workspace-path` in Client, Sidebar, and shared resource-model code whenever normalizing POSIX or Windows paths, shortening workspace paths for display, or encoding/decoding `game-agent-resource://file/…` URIs in a browser environment. It is a pure string-level utility library with no kernel plugin interface.

### Entry point

Call path helpers or resource-URI builders directly without touching any filesystem. See [`src/index.ts`](src/index.ts) and [`src/file-address.ts`](src/file-address.ts) for all exported functions.

```ts
import { fileAddressFor, parseFileAddress, resolveWorkspacePath } from '@game-agent/util-workspace-path'

const full = resolveWorkspacePath('C:\\repo', './src/app.ts') // 'C:\\repo\\src/app.ts'
const uri = fileAddressFor('sess_1', '/repo', './src/app.ts') // 'game-agent-resource://file/session/sess_1/%2Frepo%2Fsrc%2Fapp.ts'
const parsed = parseFileAddress(uri) // { scope: 'session', sessionId: 'sess_1', path: '/repo/src/app.ts' }
```

`parseFileAddress` returns `undefined` for non-`game-agent-resource://file/` strings, unknown scopes, empty paths, or malformed percent-escapes; `fileMediaUrl` returns `undefined` for unsupported base origins, relative paths, UNC paths, or control characters.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains cross-platform path rules and resource-URI grammar; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`src/index.ts` handles both `/` and `\` separators in string form so Windows host paths split and relativize accurately inside browser clients: `abbreviateHomePath` abbreviates only POSIX home prefixes, `resolveWorkspacePath` chooses `\` when `cwd` is Windows-styled with backslashes, and `fileMediaUrl` builds `api/file?path=…` URLs over `http:`, `https:`, or `game-agent-app://app/` bases while blocking `//`/`\\` UNC targets and ASCII control characters. `src/file-address.ts` defines the two scopes of `FileAddress`: `session` (`game-agent-resource://file/session/<sessionId>/<path>`) and `absolute` (`game-agent-resource://file/absolute/<path>`), component-encoding segments while keeping `:` literal for Windows drive letters and preserving one empty leading segment for UNC paths.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Workspace path classification, joining, display abbreviations, `fileAddressFor`, `fileMediaUrl`, and re-exports |
| [`src/file-address.ts`](src/file-address.ts) | `FileAddress`, `sessionFileAddress`, `absoluteFileAddress`, and `parseFileAddress` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/home-paths`](../home-paths/README.md) — Node.js host user-data path resolution and `realpath` canonicalization.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/util-workspace-path` manipulates client-facing workspace paths and resource URIs with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/util-workspace-path` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect pure string manipulation without filesystem access:

- **No `.` or `..` normalization or symlink resolution**: `parseFileAddress` and `resolveWorkspacePath` strip leading `./` prefixes only and never collapse `..` segments or touch a filesystem.
- **POSIX-only home abbreviation**: `abbreviateHomePath` leaves Windows drive and UNC paths unchanged even when `home` matches.
- **UNC paths rejected by `fileMediaUrl`**: Paths opening with `//` or `\\` return `undefined` from `fileMediaUrl` to avoid remote SMB fetches through the media endpoint.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
