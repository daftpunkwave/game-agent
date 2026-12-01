---
description: "The fs package group: abstract ctx.fs seam, local and sandboxed backends, read-before-edit observation policy, patch parsing, and model-facing file tools."
kind: "package-group"
---

# fs/ — Filesystem Seam, Policies, and Tools

English | [中文](README.zh.md)

## Summary

The `fs/` package group separates the abstract `ctx.fs` filesystem capability seam from concrete storage backends, write-fencing, read-before-edit guards, patch parsing, and model-facing tools. `@game-agent/fs` defines `FileSystem` (`ctx.fs`), opaque target/version tokens, `FsError`, and `fs/*` observation events. `@game-agent/fs-local` and `@game-agent/fs-sandbox` implement that seam on the host filesystem, while `@game-agent/fs-observation-policy` adds stale-version guards and `@game-agent/tool-fs`, `@game-agent/tool-fs-search`, and `@game-agent/tool-str-replace-editor` expose model tools. Search tools run `@vscode/ripgrep` via `ctx.subprocess` rather than `ctx.fs`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Eight packages split the filesystem seam, backends, policies, pure patch library, and model-facing tools:

| Package | Kind / Key | Role |
|---|---|---|
| [`fs/`](fs/README.md) | `ctx.fs` | Abstract `FileSystem` service contract, opaque `FsTarget`/`FsVersion` types, `FsError`, and `fs/*` events |
| [`fs-local/`](fs-local/README.md) | `LocalFileSystem` (`ctx.fs`) | Unconfined host-filesystem backend with per-target mutation locks, atomic writes, and `chokidar` watching |
| [`fs-sandbox/`](fs-sandbox/README.md) | `SandboxedFileSystem` (`ctx.fs`) | Per-call `ctx.sandboxPolicy` write-fencing wrapper around `LocalFileSystem` rejecting disallowed mutations |
| [`fs-observation-policy/`](fs-observation-policy/README.md) | `fs-observation-policy` | Event-only `fs/*` listener enforcing per-session read-before-edit and stale-version guards |
| [`fs-patch/`](fs-patch/README.md) | Library | Pure Codex-style patch parser (`parsePatch`) and LF text hunk applier (`applyHunks`) |
| [`tool-fs/`](tool-fs/README.md) | `tool-fs` | Model-facing `read`, `read_image`, `write`, `edit`, and `apply_patch` tools over `ctx.fs` |
| [`tool-fs-search/`](tool-fs-search/README.md) | `tool-fs-search` | Model-facing `glob` and `grep` discovery tools spawning `@vscode/ripgrep` over `ctx.subprocess` |
| [`tool-str-replace-editor/`](tool-str-replace-editor/README.md) | `tool-str-replace-editor` | Model-facing `str_replace_editor` tool (`view`, `create`, `str_replace`, `insert`) over `ctx.fs` |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — connects `ctx.fs` with sandbox policy, subprocesses, and shells.
- [`@game-agent/sandbox-policy`](../sandbox/sandbox-policy/README.md) — resolves per-session `SandboxExecutionPolicy` enforced by `fs-sandbox` and `tool-fs`.
- [`@game-agent/subprocess`](../subprocess/subprocess/README.md) — executes packaged ripgrep spawns for `tool-fs-search`.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
