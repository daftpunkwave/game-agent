---
description: "Token-budgeted tool-result retention plugin that spills oversized outputs to ctx.spillStore and returns bounded head/tail previews."
kind: "package-reference"
---

# @game-agent/spill-policy

English | [中文](README.zh.md)

## Summary

`@game-agent/spill-policy` hooks `tools/post-execute` and `tools/ptc-dispatch-log` to keep oversized tool outputs within a configured `maxInlineTokens` estimate. When a retainable text-and-image output exceeds `maxInlineTokens`, the plugin persists the full formatted output through `ctx.spillStore` and replaces the model-facing output with balanced head and tail slices, an exact omission count, and the spill locator notice. It leaves `read` results, mixed non-text/image results, and missing-backend calls intact, logging a warning rather than failing the tool execution.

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

Mount `@game-agent/spill-policy` alongside `@game-agent/tools` and a `ctx.spillStore` provider such as `@game-agent/spill-local`.

### When to choose it

Mount this plugin whenever tools can emit large logs, file listings, or multi-image outputs that would otherwise exhaust context budgets. To disable spilling temporarily without removing the row, omit `maxInlineTokens` (`undefined` leaves the plugin as a no-op).

### Minimal configuration

`@game-agent/base` mounts the plugin with `maxInlineTokens: 12500`; negative or fractional values throw at load time:

```yaml
- id: spill-policy
  name: '@game-agent/spill-policy'
  config:
    maxInlineTokens: 12500
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxInlineTokens` | `number` | `undefined` (disabled) | Non-negative integer ceiling on estimated retained tokens per tool output, including images and the spill notice. |

See [`src/index.ts`](src/index.ts), [`src/notice.ts`](src/notice.ts), and [`src/retention.ts`](src/retention.ts) for `Config`, notice helpers, and the head/tail retention algorithm.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin registers prepended `tools/post-execute` and `tools/ptc-dispatch-log` listeners so downstream tool transforms settle before token budgeting runs.

### Design concept

- **Routing and pricing**: Text blocks are estimated using `estimateContent` from `@game-agent/token-meter/estimate`, and image blocks are priced synchronously through `ctx.get('llm')?.imageRequestPricing(provider, model)` using the session's active request route.
- **Indivisible head/tail retention**: [`src/retention.ts`](src/retention.ts) splits the remaining budget (after reserving `GAP` and the worst-case footer notice) evenly between head and tail blocks, cutting UTF-16 strings at valid code-point boundaries while keeping images indivisible.
- **Spill persistence and PTC handling**: Full content (expanding images to readable attachment paths via `ctx.attachments` and `ctx.fs`) is saved via `ctx.spillStore.saveText()`, then replaced with `[...]` plus `formatSpillNotice()`; nested PTC bindings skip `post-execute` unless they carry images and instead bound their `tools/ptc-dispatch-log` copy while leaving the program's return value intact.
- **Best-effort fallback**: Missing `ctx.spillStore`, missing session ID (`exec.agent.session.header.id`), missing image calculators, or `saveText` errors log a warning and return the original inline result unchanged.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name`, `inject`, `Config`, `apply`) hooking tool results and PTC dispatch logs |
| [`src/retention.ts`](src/retention.ts) | `retainContent()` head/tail splitter preserving UTF-16 surrogates and whole images |
| [`src/notice.ts`](src/notice.ts) | Browser-safe `./notice` export (`formatSpillNotice`, `hasSpillNotice`) |
| [`src/types.ts`](src/types.ts) | Minimal structural `SpillPolicyExec` contract avoiding a runtime import of `@game-agent/tools` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Spill Group Overview](../README.md) — group overview of the spill seam, local store, and policy.
- [`@game-agent/spill`](../spill/README.md) — defines `ctx.spillStore` used to store spilled payloads.
- [`@game-agent/spill-local`](../spill-local/README.md) — default local filesystem backend providing `ctx.spillStore`.
- [`@game-agent/output-retention`](../../util/output-retention/README.md) — shared `describeOmitted` formatting primitive.
- [`@game-agent/tools`](../../core/tools/README.md) — owns `tools/post-execute` and `tools/ptc-dispatch-log` waterfall hooks.

-----

<a id="model-experience"></a>
## Model Experience

### Tool result bounding

#### What the model sees

When a tool output fits within `maxInlineTokens`, the model sees the original blocks unmodified; when it exceeds `maxInlineTokens` (except `read`), the model sees a head preview, `\n\n[...]\n\n`, a tail preview, and a parenthesized notice reporting omitted bytes, omitted image count (if nonzero), `Full formatted result stored at: <locator>.`, and `<retrievalHint>`.

#### Token effect

Bounds each spilled tool output and durable PTC dispatch summary to at most `maxInlineTokens` estimated tokens while shifting complete text onto external spill storage.

#### KV Cache effect

Applies only when new tool execution results return, leaving static system prompts, tool definitions, and prior conversation turns completely untouched so prompt prefix caching remains intact.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts) and [`tests/spill-policy.spec.ts`](tests/spill-policy.spec.ts):

- Omitting `maxInlineTokens` disables the plugin silently; if `maxInlineTokens` is smaller than the worst-case omission notice itself, the plugin logs a warning and keeps the full inline output rather than emitting a notice exceeding the cap.
- Results containing block types other than `text` and `image` (such as `reasoning` blocks), `read` tool results, and results replaced via `decision.value` pass through unspilled.
- Spilling is strictly best-effort: absent `ctx.spillStore`, missing `exec.agent.session.header.id`, absent `ctx.llm` image pricing, absent `ctx.attachments`/`ctx.fs` when formatting image paths, or `saveText` rejections leave full unspilled output in the conversation.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
