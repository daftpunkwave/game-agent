---
description: "Model-facing read, read_image, write, edit, and apply_patch tools over ctx.fs with bounded read windows, contextual diffs, and sandbox escalation."
kind: "package-reference"
---

# @game-agent/tool-fs

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-fs` registers the model-facing filesystem tools (`read`, `read_image`, `write`, `edit`, and opt-in `apply_patch`) over `ctx.fs`. It handles argument validation, bounded line/byte read windows with streaming for large files, `fs/observed` and `fs/*-intent` policy integration, contextual diff presentation, and fail-closed sandbox escalation (`sandbox_permissions` / `justification`) when `ctx.fs.sandboxMode` is active. `read_image` registers conditionally when `ctx.attachments` is mounted and enforces image-capable route checks.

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

Mount `@game-agent/tool-fs` alongside `tools`, `fs`, `systemPrompt`, and `workingDirectory` to expose file inspection and editing tools to agents.

### When to choose it

Choose `@game-agent/tool-fs` for standard multi-tool file access (`read`, `write`, `edit`, optional `read_image` and `apply_patch`) with line-windowed reads and unified sandbox escalation. Choose `@game-agent/tool-str-replace-editor` only when a deployment specifically requires the single Anthropic-style `str_replace_editor` tool contract.

### Minimal configuration

`@game-agent/base` mounts `tool-fs` with `applyPatch: false`; enable `applyPatch: true` when `apply_patch` should sit alongside `edit`:

```yaml
- id: tool-fs
  name: '@game-agent/tool-fs'
  config:
    applyPatch: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `read` | `boolean` | `true` | Register `read` and the `tool:read` system prompt section. |
| `readImage` | `boolean` | `true` | Register `read_image` whenever `ctx.attachments` is mounted. |
| `write` | `boolean` | `true` | Register `write` and the `tool:write` system prompt section. |
| `edit` | `boolean` | `true` | Register `edit` and the `tool:edit` system prompt section. |
| `applyPatch` | `boolean` | `false` | Register `apply_patch` and `tool:apply_patch` (`@game-agent/base` keeps `false`; mode bundles may enable it). |
| `readLimit` | `number` | `2000` | Default and maximum line count returned by one `read` call. |
| `readMaxLineLength` | `number` | `2000` | Maximum characters per line before truncation. |
| `readMaxBytes` | `number` | `51200` (50 KiB) | Maximum selected UTF-8 bytes returned by one `read` call. |
| `readStreamMinSize` | `number` | `10485760` (10 MiB) | File byte size threshold at or above which `read` switches from `readText` to `streamText`. |

See [`src/index.ts`](src/index.ts), [`src/read.ts`](src/read.ts), and [`src/read-render.ts`](src/read-render.ts) for schema definitions and bounds validation.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Bounded read windowing**: `read` stats the target once, routes files at or above `readStreamMinSize` (or unknown size) through `ctx.fs.streamText()`, caps line length and output bytes via `buildWindow()`, and emits `fs/observed` with the resulting version or absence.
- **Guarded mutations and `apply_patch`**: `write` and `edit` query the single-slot `fs/write-intent` / `fs/edit-intent` waterfalls, delegate atomic commits to `ctx.fs`, emit `fs/observed`, and compute 3-line contextual hunks (`computeHunkDiffs`). `apply_patch` runs `planPatch()` + `preflightPatch()` read-only first (without emitting `fs/observed`) so invalid syntax, missing files, or unmatched hunks change nothing before `commitPatch()` executes operations sequentially.
- **Shared sandbox escalation**: `FsSandboxController` reads `ctx.fs.sandboxMode`; when present, it requires `ctx.sandboxPolicy`, advertises `sandbox_permissions` / `justification`, gates widening through `approveEscalation()`, and wraps `FS_SANDBOX_DENIED` with `[sandbox: ...]` + escalation hint markers.
- **Image admission**: `read_image` sniffs PNG/JPEG/WebP/GIF magic bytes, checks `assertImageCapableRoute()` against the active LLM route, commits via `ctx.attachments.saveImage()`, and returns an image block plus coordinate multiplier hints if downscaled.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`) wiring enabled tools |
| [`src/read.ts`](src/read.ts), [`src/read-render.ts`](src/read-render.ts), [`src/read-target.ts`](src/read-target.ts) | `read` tool, streaming line/byte windowing, and regular-file checks |
| [`src/read-image.ts`](src/read-image.ts), [`src/image-error.ts`](src/image-error.ts) | `read_image` tool, magic-byte sniffing, route capability gate, and `ImageInputError` |
| [`src/write.ts`](src/write.ts), [`src/edit.ts`](src/edit.ts), [`src/mutation-result.ts`](src/mutation-result.ts) | `write` and `edit` tools, observation emission, and outcome builders |
| [`src/apply-patch.ts`](src/apply-patch.ts), [`src/patch/`](src/patch/index.ts), [`src/apply-patch-output.ts`](src/apply-patch-output.ts), [`src/apply-patch-presentation.ts`](src/apply-patch-presentation.ts) | `apply_patch` tool, preflight simulation, sequential commit, and replay views |
| [`src/sandbox.ts`](src/sandbox.ts), [`src/error.ts`](src/error.ts), [`src/diff.ts`](src/diff.ts), [`src/session-cwd.ts`](src/session-cwd.ts) | `FsSandboxController`, `remediateFsError()`, contextual diff cards, and session `cwd` lookup |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares `tool-fs` with `tool-fs-search` and `tool-str-replace-editor`.
- [`@game-agent/fs`](../fs/README.md) — `FileSystem` service contract and `fs/*` events consumed by these tools.
- [`@game-agent/fs-observation-policy`](../fs-observation-policy/README.md) — optional policy enforcing read-before-edit guards via `fs/*`.
- [`@game-agent/fs-patch`](../fs-patch/README.md) — underlying patch parser used by `apply_patch`.

-----

<a id="model-experience"></a>
## Model Experience

### `read`, `read_image`, `write`, `edit`, and `apply_patch`

#### What the model sees

Each enabled tool registers its parameter schema (adding `sandbox_permissions` and `justification` on `write`, `edit`, and `apply_patch` only when `ctx.fs.sandboxMode` is defined) and a scope-aware `ctx.systemPrompt` guidance section (`tool:read`, `tool:write`, `tool:edit`, `tool:apply_patch`). `read` returns numbered lines inside `<path>/<type>/<content>` XML tags with truncation notices; `read_image` returns metadata plus an attached `image` block; `write` and `edit` return concise confirmation messages; and `apply_patch` reports per-file outcomes (`Added`, `Updated`, `Moved`, `Deleted`) or structured refusal/partial-commit diagnostics.

#### Token effect

Line/byte windowing (`readLimit: 2000`, `readMaxBytes: 51200`, `readMaxLineLength: 2000`) bounds single-read prompt expansion, `write` omits echoing full written content back, and `apply_patch` batches multi-file edits into one tool call.

#### KV Cache effect

Prompt sections (`tool:read`, `tool:write`, `tool:edit`, `tool:apply_patch`) and tool schemas are static per scope (`ctx.tools.get(..., scope)`), preserving prompt prefix caching across turns until tool availability changes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts), [`src/patch/execute.ts`](src/patch/execute.ts), and [`src/read-image.ts`](src/read-image.ts):

- `apply_patch` is disabled by default (`applyPatch: false`) and commits sequentially after preflight; if an OS/provider failure occurs mid-commit after earlier operations succeeded, already-committed operations are not rolled back and the tool reports partial success plus re-read guidance.
- `read_image` registers only when `ctx.attachments` is mounted and rejects calls whenever the resolved LLM route does not explicitly support `image` input (`assertImageCapableRoute`).
- Relative paths resolve against `ctx.workingDirectory` for agent calls and fall back to the `ctx.fs` provider default for agentless calls.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
