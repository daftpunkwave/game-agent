---
description: "Action cards rendered below assistant answers with fenced-block extraction, session projections, skills, and Remote action dispatch."
kind: "package-reference"
---

# @game-agent/action-cards

English | [中文](README.zh.md)

## Summary

`@game-agent/action-cards` provides `ctx.actionCards` (`ActionCards`), allowing plugins to register interactive card kinds shown beneath assistant answers. It recovers card proposals from fenced `action-card` blocks (`fence.ts`), tracks card decisions via a session projection (`actionCardProjection`), dispatches user actions (`act`), and exposes Typert remote methods (`./typert`, `./remote`).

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

Mount `@game-agent/action-cards` when plugins offer structured post-answer interactive cards (for example quick confirm buttons or follow-up actions) that need durable decision state across reconnects and permission gating through `remoteAccess`.

### Minimal configuration

`@game-agent/action-cards` injects `['agents', 'sessionProjections', 'remoteAccess']` and defines a volatile toggle `enabled` (default `true`) in [`src/index.ts`](src/index.ts):

```yaml
- id: action-cards
  name: '@game-agent/action-cards'
  config:
    enabled: true
```

| Field | Default | Purpose |
|---|---|---|
| `enabled` | `true` | Volatile flag controlling whether registered card skill providers appear in later skill catalogs |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Plugins register named `ActionCardKind` handlers on `ActionCards` and optional skill instructions via `skillProvider`. `actionCardFences` (`fence.ts`) parses fenced `action-card` blocks emitted in assistant text, `projection.ts` folds card proposals and `action-cards/decision` plugin records into `ActionCardState`, and `act()` dispatches user clicks while tolerating concurrent plugin unloading cleanly.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ActionCards` service (`ctx.actionCards`), `Config` (`enabled`), kind registry, and `act`/`view` remotes |
| [`src/fence.ts`](src/fence.ts) | `ACTION_CARD_FENCE` and `actionCardFences` markdown block parser |
| [`src/projection.ts`](src/projection.ts) | `actionCardProjection` folding card blocks and decisions across session logs |
| [`src/types.ts`](src/types.ts) | Client-safe `ActionCardProposal`, `ActionCardView`, and `ActionCardResult` DTOs (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of human interaction services.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — projection host driving `ActionCardState` recovery.
- [`@game-agent/api-remote-access`](../../api/remote-access/README.md) — authorization checks enforced on Remote card actions.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through optional card-formatting skills exposed via `skillProvider` when `enabled` is `true` and fenced `action-card` blocks rendered in UI clients; disabling `enabled` suppresses listing new card skills while still rendering cards already emitted in text.

#### KV Cache effect

The core service injects no dynamic per-turn blocks into messages; toggling `enabled` affects only skill catalog descriptions at skill discovery boundaries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Card lifecycle and skills follow explicit session and config rules:

- Turning off `enabled` hides `skillProvider` entries from new skill catalogs but does not strip fenced `action-card` blocks already written by a model.
- Requires `ctx.agents`, `ctx.sessionProjections`, and `ctx.remoteAccess` to operate.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
