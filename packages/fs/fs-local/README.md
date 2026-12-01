---
description: "LocalFileSystem provider implementing ctx.fs on the host filesystem with realpath target keys, per-target mutation serialization, and atomic writes."
kind: "package-reference"
---

# @game-agent/fs-local

English | [中文](README.zh.md)

## Summary

`@game-agent/fs-local` implements `ctx.fs` (`LocalFileSystem`) directly over the host OS filesystem. It resolves symlinks and `~` prefixes to canonical `targetKey` identities, validates UTF-8 text while rejecting binary content, serializes concurrent mutations per target key, performs atomic temp-file replacement (preserving Win32 DACLs via lazy `koffi`), applies literal edits and `@game-agent/fs-patch` hunks, and supports `chokidar` watching. `LocalFileSystem` performs no sandbox containment (`sandboxMode` is `undefined`); mount `@game-agent/fs-sandbox` whenever writes must stay inside workspace boundaries.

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

Mount `@game-agent/fs-local` when `ctx.fs` should access the host filesystem without path-containment fencing.

### When to choose it

Choose `@game-agent/fs-local` for trusted host environments or as the base class extended by `@game-agent/fs-sandbox`. For agent profiles running untrusted model paths, mount `@game-agent/fs-sandbox` instead so mutations are fenced to writable roots.

### Minimal configuration

Both `Config` fields have defaults; setting `cwd` changes only the relative-path base:

```yaml
- id: fs
  name: '@game-agent/fs-local'
  config:
    cwd: !!js process.cwd()
```

| Field | Type | Default | Description |
|---|---|---|---|
| `cwd` | `string` | `process.cwd()` | Base directory for resolving relative paths (not a containment boundary). |
| `diffBasisMaxBytes` | `number` | `10485760` (10 MiB) | Exclusive UTF-8 byte ceiling per overwrite-diff side (`before`/`after`); must be a positive safe integer within Node.js buffer/string limits. |

See [`src/index.ts`](src/index.ts) and [`src/fsio.ts`](src/fsio.ts) for `LocalFileSystem`, `FsIoInternals`, and atomic publication details.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Canonical identity and aliasing**: `resolveLocalTarget` expands `~` prefixes, resolves relative paths against `cwd`, realpaths the deepest existing ancestor, and sets `targetKey` to the canonical realpath so hard/symlinked aliases share stale guards and mutation locks.
- **Lexical multi-key locking**: `withLock` and `withLocks` chain per-`targetKey` tail promises in code-unit lexical order so concurrent mutations on single files or moves serialize deterministically without deadlocks.
- **Atomic writes and line-ending fidelity**: `writeFileAtomic` stages an exclusive temp file and renames/replaces atomically (`replaceFileWin32` with DACL copy on Windows via [`src/win32.ts`](src/win32.ts)), while `editText` and `patchText` preserve CRLF/LF line endings on disk while returning LF-normalized diff bases.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalFileSystem` service class, `Config` schema, per-target locks, and `chokidar` `watch()` |
| [`src/fsio.ts`](src/fsio.ts) | Kernel-free host filesystem I/O, UTF-8 streaming/binary checks, literal edit, and atomic write helpers |
| [`src/win32.ts`](src/win32.ts) | Lazy `koffi` Win32 DACL read/copy and `ReplaceFileW` helpers for Windows atomic replacement |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares `fs-local` with `fs-sandbox` and other `fs/` packages.
- [`@game-agent/fs`](../fs/README.md) — `FileSystem` contract, `FsTarget`/`FsVersion`, and `FS_ERROR_CODES`.
- [`@game-agent/fs-sandbox`](../fs-sandbox/README.md) — subclasses `LocalFileSystem` to add per-call `ctx.sandboxPolicy` write fencing.
- [`@game-agent/fs-patch`](../fs-patch/README.md) — pure hunk application library invoked by `patchText` and `moveFile`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs` and `@game-agent/tool-str-replace-editor`: `LocalFileSystem` supplies canonical `displayPath` strings, opaque `FsVersion` tokens, LF-normalized `before`/`after` diff bases, and `FsError` codes.

#### KV Cache effect

None directly; `@game-agent/fs-local` registers no system prompt sections or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/fsio.ts`](src/fsio.ts):

- Performs zero sandbox containment (`sandboxMode` is `undefined`); `Config.cwd` is strictly a relative-path resolution default and allows absolute or `..` reads and writes anywhere host OS permissions permit.
- When overwrite content or existing file bytes reach `diffBasisMaxBytes` (or the prior file is binary/non-UTF-8), `writeText()` and `deleteFile()` return `before: null` rather than buffering unbounded diffs.
- Multi-target `moveFile()` writes the destination before deleting the source; if source removal fails after publication, `moveFile()` returns `{ sourceDeleted: false, sourceFailure }` rather than rolling back the destination.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
