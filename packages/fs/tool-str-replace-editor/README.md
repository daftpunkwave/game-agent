---
description: "Model-facing str_replace_editor tool (view, create, str_replace, insert) over ctx.fs with sandbox-policy enforcement and output clipping."
kind: "package-reference"
---

# @game-agent/tool-str-replace-editor

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-str-replace-editor` registers the single Anthropic-style `str_replace_editor` tool over `ctx.fs`, supporting `view` (numbered lines or 2-level directory listing), `create`, `str_replace` (unique literal match), and `insert`. It enforces absolute `path` arguments, emits `fs/observed`, queries `fs/write-intent` and `fs/edit-intent` waterfalls, and clips long views at `maxOutputChars`. When `ctx.fs.sandboxMode` is defined, it enforces `ctx.sandboxPolicy` and maps `FS_SANDBOX_DENIED` to `[sandbox: ...]`, without advertising per-call escalation arguments.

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

Mount `@game-agent/tool-str-replace-editor` alongside `tools` and `fs` when an agent should interact through the single `str_replace_editor` command surface.

### When to choose it

Choose `@game-agent/tool-str-replace-editor` for benchmarks or evaluation suites expecting the `str_replace_editor` (`view`, `create`, `str_replace`, `insert`) tool contract with absolute paths. For standard **game-agent** compositions needing `read_image`, `apply_patch`, or per-call sandbox escalation, use `@game-agent/tool-fs`.

### Minimal configuration

Both `Config` fields are optional; omit them for the default description and `16000`-character output clip:

```yaml
- id: tool-str-replace-editor
  name: '@game-agent/tool-str-replace-editor'
  config:
    maxOutputChars: 16000
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxOutputChars` | `number` | `16000` | Maximum characters returned by `view` before appending `<response clipped>`. |
| `description` | `string` | `DEFAULT_DESCRIPTION` | Non-empty model-facing description attached to the `str_replace_editor` tool schema. |

See [`src/index.ts`](src/index.ts) for `Config`, `DEFAULT_DESCRIPTION`, and command parameter validation.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Four-command dispatch**: `view` reads numbered lines (optionally sliced by 1-based `view_range: [start, end]` or `[start, -1]`) or walks directories up to depth 2 while skipping dotfiles, `node_modules`, and `__pycache__`. `create` rejects existing files (`FS_ALREADY_EXISTS`); `str_replace` requires an exact unique match (`FS_EDIT_NOT_FOUND` / `FS_AMBIGUOUS_EDIT`); `insert` inserts `new_str` after `insert_line` in `[0, lines.length]`.
- **Policy and sandbox bridging**: `MutationPolicy` checks `ctx.fs.sandboxMode`; if active, it requires `ctx.sandboxPolicy`, stamps the resolved `SandboxExecutionPolicy` onto `ctx.fs.writeText()`, and maps `FS_SANDBOX_DENIED` to `sandboxDenialMarker(mode)`. `str_replace` and `insert` also honor `fs/edit-intent` and emit `fs/observed`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), `str_replace_editor` tool, and `MutationPolicy` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares `tool-str-replace-editor` with `tool-fs` and `tool-fs-search`.
- [`@game-agent/fs`](../fs/README.md) — underlying `ctx.fs` service and `fs/*` observation/intent events.
- [`@game-agent/tool-fs`](../tool-fs/README.md) — modular multi-tool alternative with `read_image`, `apply_patch`, and escalation.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — resolves per-session `SandboxExecutionPolicy` when `ctx.fs` confines mutations.

-----

<a id="model-experience"></a>
## Model Experience

### `str_replace_editor`

#### What the model sees

The model sees one `str_replace_editor` tool accepting `command` (`view`, `create`, `str_replace`, `insert`), absolute `path`, and nullable command-specific arguments (`file_text`, `insert_line`, `new_str`, `old_str`, `view_range`), with no extra `ctx.systemPrompt` section injected by this plugin. Output uses `cat -n`-style 6-column padded line numbers or clipped directory listings.

#### Token effect

`maxOutputChars` (default `16000`) clips oversized `view` outputs with `<response clipped>` and advises using `grep -n` with `view_range` instead of dumping entire files into context.

#### KV Cache effect

Tool definition and `Config.description` remain completely static for the lifetime of the plugin context, preserving KV Cache prefix stability.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Rejects relative paths via `isAbsolute(path)` and requires `ctx.sandboxPolicy` at apply time whenever `ctx.fs.sandboxMode` is defined.
- Does not advertise or accept `sandbox_permissions` / `justification` escalation arguments (unlike `@game-agent/tool-fs`).
- `view` reads entire regular files via `ctx.fs.readText()` before applying `view_range` or `maxOutputChars` clipping (no streaming window path) and skips binary/non-UTF-8 files via `ctx.fs`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
