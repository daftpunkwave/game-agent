---
description: "Function plugin registering the whole-log turnOutline projection for bounded turn navigation previews."
kind: "package-reference"
---

# @game-agent/session-turn-outline

English | [中文](README.zh.md)

## Summary

`@game-agent/session-turn-outline` registers the `turnOutline` projection unit (`turnOutlineProjectionDefinition`) onto [`ctx.sessionProjections`](../session-projection/README.md) (`inject = ['sessionProjections']`). Folding `turn/start` boundaries, initial human prompts, and final assistant responses across the full session log, it serves bounded previews for turn navigation rails without forcing clients to page in the entire history.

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

Mount `@game-agent/session-turn-outline` (included in `@game-agent/base`) whenever chat or inspector UIs display an outline rail jumping to earlier conversation turns outside the active viewport. Clients import only types from `./client` or `./types`.

### Minimal configuration

`@game-agent/session-turn-outline` exports `name`, `inject`, and `apply` in [`src/index.ts`](src/index.ts) with no configurable schema (`config: {}`):

```yaml
- id: session-turn-outline
  name: '@game-agent/session-turn-outline'
  config: {}
```

See [`src/projection.ts`](src/projection.ts) for `turnOutlineProjectionDefinition` and [`src/types.ts`](src/types.ts) for `TurnOutlineEntry` and `TurnOutlineState`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Just like `session-stats`, `@game-agent/session-turn-outline` keeps the `turnOutline` key declaration inside pure `./types` (`./client` re-exports it cleanly) so client code avoids Zod or server imports. The reducer records `{ turn, seq }` from `turn/start` alongside bounded human prompt and response previews cleanly as logs advance.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name = 'session-turn-outline'`) registering `turnOutlineProjectionDefinition` |
| [`src/projection.ts`](src/projection.ts) | `turnOutlineProjectionDefinition` folding `turn/start` and turn previews |
| [`src/types.ts`](src/types.ts) & [`src/client.ts`](src/client.ts) | Pure `TurnOutlineEntry` and `TurnOutlineState` types (`./types`, `./client`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-projection`](../session-projection/README.md) — projection host storing `turnOutline`.
- [`@game-agent/session-stats`](../session-stats/README.md) — companion whole-log projection tracking step/time metrics.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-turn-outline` computes turn navigation outlines exclusively for human UIs and adds nothing to model prompts or tools.

#### KV Cache effect

This plugin never touches LLM requests or message histories, leaving KV Cache reuse completely unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Outline indexing reflects persisted turn events cleanly within bounded preview rules:

- Requires `@game-agent/session-projection` (`ctx.sessionProjections`) in the active profile.
- Truncates human prompt snippets cleanly to bounded preview lengths (`projection.ts`) rather than storing complete message bodies inside the projection.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
