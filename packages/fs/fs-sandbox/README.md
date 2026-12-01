---
description: "SandboxedFileSystem provider enforcing per-call ctx.sandboxPolicy write containment over LocalFileSystem while passing reads through."
kind: "package-reference"
---

# @game-agent/fs-sandbox

English | [中文](README.zh.md)

## Summary

`@game-agent/fs-sandbox` implements `ctx.fs` (`SandboxedFileSystem`) by wrapping `@game-agent/fs-local` with per-call write containment from `ctx.sandboxPolicy`. Reads, stats, listings, and file watches pass through untouched, while all five mutations (`writeText`, `editText`, `patchText`, `deleteFile`, `moveFile`) check the resolved `SandboxExecutionPolicy`. Under `read-only`, mutations fail with `FS_SANDBOX_DENIED`; under `workspace-write`, targets must canonicalize inside `writableRoots(policy)` (workspace root, additional writable roots, and temp directories); `danger-full-access` delegates unfenced. It is a trusted-code path fence, not an OS process sandbox.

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

Mount `@game-agent/fs-sandbox` in place of `@game-agent/fs-local` alongside `@game-agent/sandbox-policy` so `ctx.fs` enforces per-call write containment.

### When to choose it

Choose `@game-agent/fs-sandbox` in every agent profile where `ctx.fs` mutations must respect `read-only` or `workspace-write` sandbox modes (such as `@game-agent/base`). Swap to `@game-agent/fs-local` only when host writes need no policy fence.

### Minimal configuration

`@game-agent/fs-sandbox` reuses `@game-agent/fs-local`'s `Config` (`cwd`, `diffBasisMaxBytes`) verbatim; the default sandbox mode and roots come from `ctx.sandboxPolicy`:

```yaml
- id: fs-sandbox
  name: '@game-agent/fs-sandbox'
  config:
    cwd: !!js process.cwd()
```

| Field | Type | Default | Description |
|---|---|---|---|
| `cwd` | `string` | `process.cwd()` | Inherited relative-path resolution base (containment uses `ctx.sandboxPolicy`, not `cwd`). |
| `diffBasisMaxBytes` | `number` | `10485760` (10 MiB) | Inherited exclusive UTF-8 byte ceiling per overwrite-diff side (`before`/`after`). |

See [`src/index.ts`](src/index.ts) and [`src/containment.ts`](src/containment.ts) for `SandboxedFileSystem` and `isPathUnder()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Fresh re-canonicalization on mutation**: `checkedTarget()` resolves `policy ?? this.ctx.sandboxPolicy.resolve()`. Under `workspace-write`, it re-calls `this.resolve(target.displayPath)` immediately before mutating so a concurrently swapped ancestor symlink cannot bypass containment, and forwards the freshly resolved `FsTarget` to `super.*`.
- **Containment with Windows alias fallback**: [`src/containment.ts`](src/containment.ts) tests lexical containment first for canonical spellings and falls back to `fs.promises.realpath` / volume-device identity when roots use Windows 8.3 short names or substituted drives.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxedFileSystem` subclass (`inject = ['sandboxPolicy']`), `sandboxMode` getter, and `checkedTarget()` |
| [`src/containment.ts`](src/containment.ts) | `isPathUnder()` lexical and filesystem-identity containment check |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares `fs-sandbox` with `fs-local` and `fs-observation-policy`.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — resolves `SandboxExecutionPolicy` and `additionalWritableRoots`.
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.md) — provides `writableRoots()` and escalation marker helpers.
- [`@game-agent/fs-local`](../fs-local/README.md) — provides the inherited storage, locking, and atomic-write mechanics.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs` and `@game-agent/tool-str-replace-editor`: `SandboxedFileSystem.sandboxMode` causes `tool-fs` to advertise `sandbox_permissions` / `justification` fields, and `FS_SANDBOX_DENIED` triggers `[sandbox: ...]` denial markers.

#### KV Cache effect

None directly; `@game-agent/fs-sandbox` registers no system prompts, though exposing `sandboxMode` enables static escalation parameters on `tool-fs` mutating schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/containment.ts`](src/containment.ts):

- Fences mutations only (`writeText`, `editText`, `patchText`, `deleteFile`, `moveFile`); all reads, `stat`, `lstat`, `listDir`, and `watch` pass through unconfined.
- `workspace-write` permits mutations under OS temp directories (`writableRoots(policy)` includes `/tmp` and `os.tmpdir()`) in addition to `workspaceRoot` and `additionalWritableRoots`.
- `checkedTarget()` narrows but cannot eliminate OS-level TOCTOU between `resolve()` and `writeFileAtomic` on host filesystems; kernel-level isolation of arbitrary code requires `@game-agent/bash-sandbox` or `@game-agent/pwsh-sandbox`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
