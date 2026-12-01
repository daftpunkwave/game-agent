---
description: "Token-meter-driven BasicCompactionEngine backend supporting automatic pressure, model-switch, context-overflow, and manual idle-session LLM summarization with prefix-cache reuse."
kind: "package-reference"
---

# @game-agent/compaction-basic

English | [中文](README.zh.md)

## Summary

`@game-agent/compaction-basic` implements `ctx.compaction` (`BasicCompactionEngine`) using `ctx.tokenMeter` for pressure, retention, and shrink verification, plus `ctx.llm.stream` for one-shot conversation summarization. When `auto` is enabled, it compacts between agent steps (`agent/pre-step`), before model switches (`agent/request`), and after `CONTEXT_WINDOW_EXCEEDED` failures (`agent/request-error`), invoking `ctx.toolResultPruner` first if mounted. It also fulfills manual `/compact` requests through `compactNow` when the agent is idle. Pressure checks require routed adapter models to declare positive `contextWindow` capacities.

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

Mount `BasicCompactionEngine` alongside `@game-agent/llm`, `@game-agent/token-meter`, `@game-agent/session`, and `@game-agent/session-projection`; mount `@game-agent/compaction-tool-result-pruner` as well when oversized tool results should be trimmed before LLM summarization.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/compaction-basic` as the standard `ctx.compaction` backend when you want threshold-based retention, per-model overrides (`modelPolicies`), prefix-cache-friendly LLM summarization, and overflow recovery. Replace or subclass `BasicCompactionEngine.summarize` only if you need non-LLM template summaries or remote summarization endpoints.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml` (all fields optional; defaults match [`src/config.ts`](src/config.ts) and [`src/types.ts`](src/types.ts)):

```yaml
- id: compaction-basic
  name: '@game-agent/compaction-basic'
  config:
    thresholdRatio: 0.8
    retainRatio: 0.16
    auto: true
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `thresholdRatio` | `number` | `0.8` | Number in `(0, 1]`; capped by `contextWindow - reservedCompletionTokens - headroomTokens` |
| `headroomTokens` | `number` | `65536` | Non-negative integer headroom beyond reserved output tokens |
| `retainRatio` | `number` | `0.16` | Number in `(0, 1]`; mutually exclusive with `retainTokens` and `< thresholdRatio` |
| `retainTokens` | `number` | `undefined` | Non-negative integer absolute tail budget; mutually exclusive with `retainRatio` |
| `summarizationProvider` | `string` | `''` | Must be paired with `summarizationModel` (both empty inherits conversation route) |
| `summarizationModel` | `string` | `''` | Must be paired with `summarizationProvider` |
| `maxTokens` | `number` | `headroomTokens` | Positive integer summary completion cap |
| `compactionRetries` | `number` | `1` | Non-negative integer extra passes if still above threshold after one compaction |
| `maxOverflowRetries` | `number` | `1` | Non-negative integer retries on `CONTEXT_WINDOW_EXCEEDED` (`0` disables) |
| `modelPolicies` | `ModelCompactPolicyConfig[]` | `[]` | Exact `{ provider, model, ...policy }` overrides; duplicate targets reject at load |
| `auto` | `boolean` | `true` | Attaches `agent/pre-step`, `agent/status`, `agent/request`, `session/event`, and `agent/request-error` listeners |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

`BasicCompactionEngine` separates policy resolution (`src/config.ts`), durable transaction mechanics (`src/region.ts`), and cache-preserving LLM summarization (`src/summarizer.ts`). `selectCompactableRange` skips any `system/message` at surface index `0`, walks backward from the tail until `retainTokens` is met, and backs up to a `toolPairingBalancedBefore` cut. `compactSurfaceRegion` appends `compaction/start` as a durable lock, runs summarization (invoking `compaction/summary-error` listeners for recoverable errors such as image offload), rejects summaries whose framed token estimate is not strictly smaller than the shadowed span, commits `compaction/summary` plus a `replace` `user/message` (`compactCheckpointSource`), and closes with `compaction/end`. Automatic compaction requires the whole surface unchanged (`whole-surface`), whereas manual `compactNow` validates only `selected-span` stability inside `agent.runMaintenance` and flushes via `ctx.sessions.flush`.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `BasicCompactionEngine` service, auto-compaction listeners, and `compactIfNeeded`/`compactNow`/`compactRegion` |
| [`src/config.ts`](src/config.ts) | Load-time validation, `resolveConfig`, `resolveTargetPolicy`, `resolveCompactSpec`, and `TargetPressureConfigError` |
| [`src/types.ts`](src/types.ts) | `BasicCompactionConfig`, `ModelCompactPolicyConfig`, and `LlmRequestPurposeMap['compaction']` augmentation |
| [`src/region.ts`](src/region.ts) | `selectCompactableRange`, `compactSurfaceRegion`, stability checks, and lock inspection |
| [`src/summarizer.ts`](src/summarizer.ts) | `summarizeWithLlm` (`purpose: 'compaction'`) and `frameSummary` (`<compacted-summary>`) |
| [`src/answered-route.ts`](src/answered-route.ts) | `compactionAnsweredRoute` session projection tracking the latest `assistant/message` route |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/compaction`](../compaction/README.md) — `CompactionEngine` seam, `compaction/*` event contracts, and tool-pairing checks.
- [`@game-agent/compaction-tool-result-pruner`](../compaction-tool-result-pruner/README.md) — optional pre-summary pruning invoked via `ctx.get('toolResultPruner')`.
- [`@game-agent/token-meter`](../../llm/token-meter/README.md) — `ctx.tokenMeter` measurement and heuristic shadow pricing.
- [`@game-agent/compaction-image-offload`](../compaction-image-offload/README.md) — recovers `IMAGE_OFFLOAD_REQUIRED` during `compaction/summary-error`.

-----

<a id="model-experience"></a>
## Model Experience

<a id="model-experience-basic-compaction"></a>
### BasicCompactionEngine

#### What the model sees

During summarization, `summarizeWithLlm` replays the conversation's own leading `system/message`, tool schemas, and shadowed surface messages followed by a final user message containing `COMPACTION_INSTRUCTION` (requesting the 8 structured Markdown sections from `## Primary Request and Intent` to `## Critical Context` with no tool calls). After commit, future turns see the replaced span condensed into one `user/message` (`compactCheckpointSource`) wrapping the summary in `CHECKPOINT_PREAMBLE` and `<compacted-summary>...</compacted-summary>`, while preserving the leading system head and retained recent tail.

#### Token effect

Each summary executes one auxiliary `ctx.llm.stream` call (`purpose: 'compaction'`) bounded by `maxTokens` and commits only if `framedSummaryTokenCount < shadowedRouteTokenCount`. Subsequent model requests see lower input token counts matching the replaced span minus the compact checkpoint.

#### KV Cache effect

`buildSummarizationInput` keeps the leading `system/message`, `requestHeader().tools`, and shadowed messages verbatim before appending `COMPACTION_INSTRUCTION` at the end, allowing the auxiliary summary request to reuse the provider's warm prefix KV Cache. After commit, replacing older surface messages shifts the prefix boundary once at the checkpoint while leaving the leading `system/message` and retained tail cache-aligned across later turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/config.ts`](src/config.ts), [`src/index.ts`](src/index.ts), and [`src/region.ts`](src/region.ts):

- Pressure-based compaction requires the routed model info to advertise a positive `contextWindow` leaving positive budget after `reservedCompletionTokens` and `headroomTokens`, throwing `TargetPressureConfigError` otherwise.
- Range compaction cannot shrink a single oversized retained node, a `system/message` at surface index `0`, or the request envelope itself; when no balanced non-empty span qualifies, `compactIfNeeded` returns `null` (or throws on model switches and retry exhaustion).
- `summarizeWithLlm` fails closed on image output (`UNSUPPORTED_CONTENT`), empty summary text, or `max-tokens` truncation, and `compactSurfaceRegion` aborts if the framed checkpoint does not strictly reduce estimated route tokens.
- `compactNow` requires an idle agent with no queued waking work (`ManualCompactionError('busy')` otherwise) and rejects when an unmatched `compaction/start` exists without a newer `session/end-seed`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
