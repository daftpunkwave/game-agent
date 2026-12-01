---
description: "Model-facing present tool that declares existing workspace files as the turn's deliverables and records them as deliverables/presented session events."
kind: "package-reference"
---

# @game-agent/tool-present

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-present` registers the model-facing `present` tool. The model passes one or more existing regular files, each with an optional description, and a successful call appends a `deliverables/presented` event to the calling session so a client can show those files as deliverables of the turn. Files are referenced by path, never copied, so the user opens their current contents. Choose it when the model should point the user at finished files such as documents or spreadsheets instead of pasting them into the answer.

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

Mount the plugin in an agent composition that already provides `ctx.tools`, `ctx.fs`, `ctx.agents`, and `ctx.workingDirectory`.

### When to choose it

Choose `@game-agent/tool-present` when a client renders presented files, for example as file cards. Pair it with [`@game-agent/deliverable-file-references`](../deliverable-file-references/README.md), whose prompt guidance tells the model when to call `present` and when an inline link is enough. Omit it from compositions whose clients do not read `deliverables/presented` events.

### Minimal configuration

```yaml
- id: present
  name: '@game-agent/tool-present'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxFiles` | `number` | `8` | Maximum files accepted by one call; must be a positive integer |

[`src/index.ts`](src/index.ts) defines `Config`, the tool schema, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how a call becomes a session event; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`apply()` validates `maxFiles` and registers `present` with `ctx.tools.register(defineTool(...))`, so every call runs through the shared tool execution pipeline. `execute()` requires an agent with an open turn, resolves each path against `ctx.workingDirectory.ensure()`, rejects missing paths and anything that is not a regular file (`FS_NOT_FOUND`, `FS_NOT_REGULAR_FILE`), and returns `{ turn, files }` with absolute paths. The event is written only after the final result: a `tools/result` listener appends `deliverables/presented` with the turn, the call id, and the files, and skips failed results, so a call that a later policy step turns into an error leaves no delivery.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, the `present` tool, and the `tools/result` listener |
| [`src/types.ts`](src/types.ts) | `PresentedFile` and the `deliverables/presented` session event declaration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/deliverables/`](../README.md) — group overview of delivery guidance, declarations, and change records.
- [`@game-agent/deliverable-file-references`](../deliverable-file-references/README.md) — prompt guidance that decides when the model calls `present`.
- [`@game-agent/tools`](../../core/tools/README.md) — registry and execution pipeline the tool runs through.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — the directory relative paths resolve against.

-----

<a id="model-experience"></a>
## Model Experience

### `present`

#### What the model sees

The tool schema `present({ files: [{ path, description? }] })`, whose description says hosts may show presented files only after the turn ends, recommends one or two deliverables per call, and asks for at most four. A successful result renders one `Presented <absolute path>` line per file.

#### Token effect

One small tool schema in every request while mounted, plus one short line per presented file in the result.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix; mounting or unmounting the plugin changes the tool list and the cached prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts):

- Files are recorded by path only; moving, editing, or deleting a file after the call changes or breaks what the user opens.
- Only regular files are accepted; directories and other entry types fail with `FS_NOT_REGULAR_FILE`.
- The schema asks for at most four files per call, while `maxFiles` (default `8`) is the enforced limit.
- A call outside an agent session or an open turn fails with a tool-context error.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
