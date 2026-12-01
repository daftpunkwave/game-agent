---
description: "Pure Codex-style patch parser (parsePatch) and LF text hunk updater (applyHunks) with structured match diagnostics."
kind: "package-library"
---

# @game-agent/fs-patch

English | [中文](README.zh.md)

## Summary

`@game-agent/fs-patch` parses Codex-style multi-file patch envelopes (`*** Begin Patch` ... `*** End Patch`) and applies ordered hunks onto LF-normalized text with structured failure diagnostics. `@game-agent/fs-local` consumes `applyHunks` in `patchText()` and `moveFile()`, while `@game-agent/tool-fs` consumes `parsePatch` and `PatchParseError` for `apply_patch`. It performs zero filesystem or Node.js I/O, leaving path resolution, permissions, and atomic commits to callers.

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

Use `@game-agent/fs-patch` when you need to parse `*** Add File` / `*** Delete File` / `*** Update File` (`*** Move to`) patch documents or apply `PatchHunk` arrays to in-memory LF text without touching disk. It exports plain functions and classes only and registers no kernel plugin.

### Entry point

Parse patch text with `parsePatch()`, which throws `PatchParseError` (carrying `lineNumber` and message) on syntax errors, then apply each update operation's `hunks` with `applyHunks()`. See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for full contracts.

```ts
import { applyHunks, parsePatch } from '@game-agent/fs-patch'

const ops = parsePatch(rawPatchText)
for (const op of ops) {
  if (op.kind === 'update') {
    const result = applyHunks(originalLfText, op.hunks)
    if (!result.ok) throw new Error(`Line ${result.failure.hunkLineNumber} (${result.failure.stage})`)
  }
}
```

On match failure, `applyHunks()` returns `{ ok: false, failure }` (`HunkApplyFailure` naming `hunkLineNumber`, `stage`, `searchStart`, and `pattern`) with no partially applied text.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Strict envelope parsing**: [`src/parse.ts`](src/parse.ts) adapts OpenAI Codex `parser.rs` / `streaming_parser.rs` to split lines, require `*** Begin Patch` and `*** End Patch`, allow lenient outer heredoc wrappers, and parse `*** Add File:`, `*** Delete File:`, `*** Update File:`, optional `*** Move to:`, `@@` anchors, space/`+`/`-` hunk lines, and `*** End of File`.
- **Sequential fuzzy-line hunk matching**: [`src/apply.ts`](src/apply.ts) adapts `seek_sequence.rs` / `file_update.rs`, advancing a monotonic `lineIndex` cursor, matching `@@` context anchors, trying exact then whitespace-trimmed/Unicode-normalized passes, retrying without a trailing empty line when needed, and snapping `isEndOfFile` hunks to the file tail.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting `parsePatch`, `PatchParseError`, `applyHunks`, and types |
| [`src/parse.ts`](src/parse.ts) | Codex-format patch parser and `PatchParseError` |
| [`src/apply.ts`](src/apply.ts) | Sequential LF text hunk matcher and updater (`applyHunks`) |
| [`src/types.ts`](src/types.ts) | `PatchHunk`, `PatchOperation`, `HunkApplyFailure`, and `ApplyHunksResult` types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — places `fs-patch` alongside `fs-local` and `tool-fs`.
- [`@game-agent/tool-fs`](../tool-fs/README.md) — exposes `apply_patch` over `parsePatch()` and `ctx.fs`.
- [`@game-agent/fs-local`](../fs-local/README.md) — invokes `applyHunks()` inside `patchText()` and `moveFile()`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-fs` (`apply_patch`), which exposes the `*** Begin Patch` grammar in tool parameters and returns `PatchParseError` or `HunkApplyFailure` diagnostics to the model on syntax or match failures.

#### KV Cache effect

None directly; `@game-agent/fs-patch` registers no system prompts or tool definitions.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/parse.ts`](src/parse.ts) and [`src/apply.ts`](src/apply.ts):

- Supports Codex-style `*** Begin Patch` / `*** End Patch` syntax only; standard unified diffs (`diff --git`, `--- a/...`, `+++ b/...`) are rejected by `parsePatch()`.
- Paths remain unresolved raw strings in `PatchOperation`; callers must resolve, check containment, and handle line-ending restoration (`CRLF` vs `LF`) on their own.
- `applyHunks()` operates sequentially on LF-normalized strings in memory; multi-file ordering, preflight simulation, and partial-failure reporting belong to `@game-agent/tool-fs`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
