---
description: "Function plugin registering the whole-log sessionStats projection for turn counts, step counts, and LLM/tool wall times."
kind: "package-reference"
---

# @game-agent/session-stats

English | [中文](README.zh.md)

## Summary

`@game-agent/session-stats` registers the `sessionStats` projection unit (`sessionStatsProjectionDefinition`) onto [`ctx.sessionProjections`](../session-projection/README.md) (`inject = ['sessionProjections']`). It folds step boundaries, embedded stream timestamps, tool pairs, and assembled assistant messages into whole-log turn/step counts and cumulative LLM, tool, first-token, and decode wall times, while exposing browser-safe `./types` and `./client` faces.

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

Mount `@game-agent/session-stats` (included in `@game-agent/base`) when UIs or session lists display elapsed model/tool wall times and turn/step statistics. Browser UIs import types only from `./client` or `./types`.

### Minimal configuration

`@game-agent/session-stats` exports `name`, `inject`, and `apply` in [`src/index.ts`](src/index.ts) with no `Config` schema (`config: {}`):

```yaml
- id: session-stats
  name: '@game-agent/session-stats'
  config: {}
```

See [`src/projection.ts`](src/projection.ts) for exact folding semantics and [`src/types.ts`](src/types.ts) for `SessionStatsProjection`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Keeping the `sessionStats` projection key declaration cleanly isolated in `./types` (`client.ts` re-exporting it for client bundles) allows web UIs to read typed projection snapshots without pulling in Zod or LLM stream utilities. The reducer anchors timing metrics on `step/end` and embedded stream timestamps cleanly across replays.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name = 'session-stats'`) registering `sessionStatsProjectionDefinition` |
| [`src/projection.ts`](src/projection.ts) | `sessionStatsProjectionDefinition` folding counts and LLM/tool wall times |
| [`src/types.ts`](src/types.ts) & [`src/client.ts`](src/client.ts) | Pure `SessionStatsProjection` key declaration (`./types`, `./client`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-projection`](../session-projection/README.md) — registry hosting `sessionStats`.
- [`@game-agent/token-meter`](../../llm/token-meter/README.md) — companion projection tracking token counts alongside timing stats.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-stats` computes read-only timing and turn-count metrics from durable session logs without altering model prompts or tools.

#### KV Cache effect

This plugin merely folds completed session events for UI consumption and has zero KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Accuracy depends on session boundary and stream timing metadata:

- Requires `@game-agent/session-projection` (`ctx.sessionProjections`) in the active profile.
- Relies on timestamps recorded in durable `step/*` and embedded `AssistantStreamRecord` events; interrupted turns lacking closing boundaries reflect partial wall times until settled.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
