---
description: "Replay-safe model-free tool-result pruning service (ctx.toolResultPruner) keeping head and tail Unicode code points of oversized tool/result nodes with compaction/prune shadow pricing."
kind: "package-reference"
---

# @game-agent/compaction-tool-result-pruner

English | [中文](README.zh.md)

## Summary

`@game-agent/compaction-tool-result-pruner` provides `ctx.toolResultPruner` (`ToolResultPruner`) to shrink oversized `tool/result` nodes on `session.surface` without calling an LLM. When total text across a node's `text` blocks exceeds `thresholdChars`, `pruneSession` logs a `compaction/prune` shadow-price event priced by `ctx.tokenMeter` and appends a `replace` `tool/result` retaining leading `headChars`, `PRUNE_MARKER`, and trailing `tailChars` Unicode code points. Non-text blocks stay in order, and surrogate pairs never split. Because `ToolResultPruner` registers no turn listeners itself, automatic runs require a caller such as `@game-agent/compaction-basic`.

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

Mount `ToolResultPruner` before or alongside `@game-agent/compaction-basic` (or call `ctx.toolResultPruner.pruneSession(session)` directly) when large tool outputs should be trimmed deterministically without an auxiliary model call.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/compaction-tool-result-pruner` when you want replay-safe, deterministic middle truncation of verbose tool results prior to full conversation summarization. Unlike `@game-agent/spill-policy` (which caps inline output at tool completion), this pruner operates later on `session.surface` nodes while keeping full-fidelity originals in the append-only session log.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; requires `ctx.tokenMeter` (`inject = ['tokenMeter']`), with defaults defined in [`src/config.ts`](src/config.ts):

```yaml
- id: tool-result-pruner
  name: '@game-agent/compaction-tool-result-pruner'
  config:
    thresholdChars: 8192
    headChars: 4096
    tailChars: 1024
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `thresholdChars` | `number` | `8192` | Positive integer; prunes when total text code points exceed this limit |
| `headChars` | `number` | `4096` | Non-negative integer leading code points retained |
| `tailChars` | `number` | `1024` | Non-negative integer trailing code points retained; `headChars + marker + tailChars <= thresholdChars` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/config.ts`, `resolveConfig` validates allowed keys and ensures `headChars + codePointLength(PRUNE_MARKER) + tailChars <= thresholdChars` so every replacement strictly stays within `thresholdChars` (where `PRUNE_MARKER` is `'\n\n[... tool result middle pruned ...]\n\n'`). `ToolResultPruner.pruneContent` spreads each `text` block with `Array.from` so boundaries never split UTF-16 surrogate pairs, keeps non-text blocks intact in position, and inserts `PRUNE_MARKER` once across the removed middle span. `pruneSession` snapshots `session.surface.nodes`, then for each over-budget `tool/result` appends a `compaction/prune` shadow-price event (`ctx.tokenMeter.estimateMessage(original)`) synchronously before the `replace` `tool/result` referencing `sourceEventSeqs: [seq]`.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ToolResultPruner` service (`ctx.toolResultPruner`), `measureContent`, `pruneContent`, and `pruneSession` |
| [`src/config.ts`](src/config.ts) | `PRUNE_MARKER`, `DEFAULTS`, `codePointLength`, and `resolveConfig` validation |
| [`src/types.ts`](src/types.ts) | `ToolResultPruneConfig`, `ResolvedConfig`, `PrunedEntry`, and `PruneResult` types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/compaction-basic`](../compaction-basic/README.md) — invokes `ctx.get('toolResultPruner')?.pruneSession(...)` during pressure and overflow compaction.
- [`@game-agent/compaction`](../compaction/README.md) — defines the `compaction/prune` shadow-price protocol.
- [`@game-agent/token-meter`](../../llm/token-meter/README.md) — provides `estimateMessage` required by `ToolResultPruner`.
- [`@game-agent/spill-policy`](../../spill/spill-policy/README.md) — trims oversized tool outputs before they first enter the session log.

-----

<a id="model-experience"></a>
## Model Experience

<a id="model-experience-tool-result-pruner"></a>
### ToolResultPruner

#### What the model sees

For every `tool/result` node whose concatenated `text` blocks exceed `thresholdChars` code points, the model sees the retained leading `headChars` code points, `\n\n[... tool result middle pruned ...]\n\n`, and the trailing `tailChars` code points, with non-text blocks left unchanged.

#### Token effect

Truncating verbose tool results reduces input token usage directly without making an extra LLM summarization call; `compaction/prune` records `shadowedTokenCount` for `ctx.tokenMeter` consumers.

#### KV Cache effect

Each replacement rewrites an existing `tool/result` node on `session.surface` only when `pruneSession` runs (such as on compaction pressure or overflow), invalidating the KV Cache from the earliest pruned tool result forward on the next turn and stabilizing thereafter.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/config.ts`](src/config.ts):

- `ToolResultPruner` registers no automatic turn or step listeners; automatic pruning happens only when a consumer (such as `@game-agent/compaction-basic`) invokes `pruneSession`.
- Budget measurement and slicing count only `text` content blocks by Unicode code point (multi-code-point grapheme clusters can still split) and leave non-text blocks such as images unmeasured and unpruned.
- Replacements commit individually inside `pruneSession`; if a later `session.append` throws during the pass, earlier pruned replacements remain durable in the session log.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
