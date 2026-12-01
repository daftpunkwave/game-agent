---
description: "Replay-aware token measurement service (ctx.tokenMeter) projecting context pressure, cumulative usage, and surface breakdowns."
kind: "package-reference"
---

# @game-agent/token-meter

English | [中文](README.zh.md)

## Summary

`@game-agent/token-meter` provides `TokenMeter` (`ctx.tokenMeter`), computing both provider-reported token usage (`tokenUsage`) and live context pressure (`contextPressure`, `contextBreakdown`) from durable session logs and projections (`inject = ['sessionProjections']`). It reconciles route-specific image pricing (`route-pricing.ts`), heuristic text estimation (`./estimate`), O(1) surface folds, and compaction replacements without double-counting replayed turns.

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

### When to choose it

Mount `@game-agent/token-meter` when compaction policies (`@game-agent/compaction-basic`), UI meters, or session summaries need replay-consistent `pressureTokens`, `systemTokens`, `toolsTokens`, `messageTokens`, or per-turn token breakdowns (`./client`).

### Minimal configuration

`@game-agent/token-meter` rejects unknown configuration keys (`TokenMeterConfig: Record<string, never>`) in [`src/index.ts`](src/index.ts):

```yaml
- id: token-meter
  name: '@game-agent/token-meter'
  config: {}
```

Subpaths include `./client` (browser-safe projections and `deriveTurnTokenUsage`) and `./estimate` (`estimateMessage`, `estimateToolsTokens`). See [`src/index.ts`](src/index.ts) for `contextPressure`, `measure`, and `estimateMessage`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Because heuristic estimators (`estimate.ts`) must match the O(1) incremental surface fold (`surface-projection.ts`) and compaction shadow-price claims, `@game-agent/token-meter` shares fixed-density rules across live measurements and projection checkpoints. `route-pricing.ts` substitutes exact provider image/file costs once a model route is resolved (`measurementProjectionDefinition`), while `usage-projection.ts` anchors `pressureTokens` on actual provider `TokenUsage` from `AssistantStreamRecord`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TokenMeter` service (`ctx.tokenMeter`), empty config guard, `contextPressure`, `measure` |
| [`src/estimate.ts`](src/estimate.ts) | Heuristic token estimation (`estimateMessage`, `estimateToolsTokens`, `./estimate`) |
| [`src/usage-projection.ts`](src/usage-projection.ts) & [`src/breakdown-projection.ts`](src/breakdown-projection.ts) | `tokenUsage`, `contextPressure`, and `contextBreakdown` session projections |
| [`src/measurement-projection.ts`](src/measurement-projection.ts) & [`src/route-pricing.ts`](src/route-pricing.ts) | Replay-safe measurement checkpoints and provider-specific image pricing |
| [`src/surface-fold.ts`](src/surface-fold.ts) & [`src/surface-projection.ts`](src/surface-projection.ts) | O(1) incremental surface token tracking and compaction shadow-price adjustments |
| [`src/turn-usage.ts`](src/turn-usage.ts) & [`src/client.ts`](src/client.ts) | Per-turn usage derivation and browser-safe `./client` exports |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of model adapters and metering.
- [`@game-agent/compaction`](../../compaction/compaction/README.md) — consumes token pressure triggers from `ctx.tokenMeter`.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — durable checkpoint host driving token projections.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/token-meter` measures token consumption and surface pressure passively for triggers and UI meters without adding prompt sections or tools.

#### KV Cache effect

Purely observes session logs and request structures; introduces zero prompt or prefix changes that affect KV Cache hits.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Metering accuracy depends on provider usage telemetry and heuristic alignment:

- Rejects any keys inside plugin `Config` (`unknown key "..." (no settings are supported)`).
- Before a model route reports actual provider `TokenUsage`, `contextPressure` relies on fixed-density heuristics rather than exact model tokenizer counts.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
