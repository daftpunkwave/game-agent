---
description: "System prompt guidance plugin telling the model how to link existing files in its answer and when to publish deliverables with the present tool."
kind: "package-reference"
---

# @game-agent/deliverable-file-references

English | [中文](README.zh.md)

## Summary

`@game-agent/deliverable-file-references` adds one fixed `ui:deliverable-file-references` section to the system prompt. The section tells the model to show primary results in its final answer, to link every mention of an existing file to its absolute path in Markdown, and to use the `present` tool only for complete deliverables that benefit from separate access. Choose it for clients that turn file links into clickable references and render presented files. It registers no tools and reads no files.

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

Mount the plugin next to `@game-agent/system-prompt`; it has no configuration.

### When to choose it

Choose `@game-agent/deliverable-file-references` when a client resolves Markdown file links in answers and shows files recorded by [`@game-agent/tool-present`](../tool-present/README.md). Without such a client the guidance only lengthens the prompt, so omit it from compositions whose output is plain text, such as one-shot terminal runs.

### Minimal configuration

```yaml
- id: deliverable-file-references
  name: '@game-agent/deliverable-file-references'
```

[`src/index.ts`](src/index.ts) holds the guidance text and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the guidance enters the prompt; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`apply()` calls `ctx.systemPrompt.section()` once with the name `ui:deliverable-file-references`, the registry order `DELIVERABLE_FILE_REFERENCES`, the fixed guidance text, and a retirement line. The section lives as long as the plugin: unloading it removes the section, and sessions that already received it are sent the retirement line instead, so a running conversation learns that the earlier instructions no longer apply.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, the guidance text, and `apply()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/deliverables/`](../README.md) — group overview of delivery guidance, declarations, and change records.
- [`@game-agent/tool-present`](../tool-present/README.md) — the tool the guidance tells the model to use for deliverables.
- [`@game-agent/system-prompt`](../../core/system-prompt/README.md) — section registry, ordering, and retirement lines.

-----

<a id="model-experience"></a>
## Model Experience

### `ui:deliverable-file-references`

#### What the model sees

One system prompt paragraph: show primary results in the final answer, embed images with `![Description](</absolute/path>)` and link files with `[Description](</absolute/path>)`, wrap Markdown file destinations in angle brackets, use `present` only for complete deliverables, link every mention of an existing file outside commands and code blocks to its absolute path with optional `#L24` or `#L24-L30`, and keep full paths out of link labels.

#### Token effect

One paragraph of about 190 English words in every request while mounted.

#### KV Cache effect

The text is fixed, so the section stays in the stable system prompt prefix; mounting or unmounting the plugin changes the prefix once.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts):

- The guidance mentions `present`, but the plugin does not mount `@game-agent/tool-present`; a composition that adds this section without the tool gives the model advice it cannot follow.
- The text is fixed and has no configuration, so link syntax and wording cannot be adapted per client.
- The package has no tests: its only test compared the text with recorded system prompt snapshots, which are not part of this repository.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
