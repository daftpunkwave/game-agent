---
description: "Event-sourced same-session goal service (ctx.goals) with compare-and-set revisions, replay projection, and process-local continuation activation."
kind: "package-reference"
---

# @game-agent/goal

English | [中文](README.zh.md)

## Summary

`@game-agent/goal` provides the `ctx.goals` (`GoalService`) plugin for storing and mutating a single persisted goal inside an Agent's own session log. It enforces compare-and-set mutations (`create`, `edit`, `pause`, `resume`, `complete`, `block`, `clear`), exposes a cropped `goal` session projection, and maintains process-local `armed`/`disarmed` activation state. Choose this package whenever `@game-agent/command-goal`, `@game-agent/tool-goal`, or `@game-agent/goal-round-driver` is mounted. Goal activation always resets to `disarmed` on agent creation, session resume, or fork until explicitly resumed.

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

Mount `@game-agent/goal` once per deployment alongside `@game-agent/agent` and `@game-agent/session-projection` so `ctx.goals` is available to goal commands, tools, and drivers.

### When to choose it

Choose `@game-agent/goal` when a long-running task should track its phase, objective, and round budget inside the session's own `goal/change` event stream rather than external storage. It owns durable state and activation tracking only; mount [`@game-agent/goal-round-driver`](../goal-round-driver/README.md) for automatic round execution.

### Minimal configuration

Mount `@game-agent/goal` in Kernel YAML with an optional default round limit:

```yaml
- id: goal
  name: '@game-agent/goal'
  config:
    defaultMaxGoalRounds: 256
```

| Field | Type | Default | Description |
|---|---|---|---|
| `defaultMaxGoalRounds` | `number` | `256` | Positive safe-integer cap applied when `create()` omits `maxGoalRounds` |

See [`src/index.ts`](src/index.ts) for `GoalService` methods, `Config`, and `goalProjectionDefinition`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how durable goal state and runtime activation work; external usage is covered in [Use this package](#use-this-package).

### Design concept

`GoalService` registers `goalProjectionDefinition` (`key: 'goal'`, `stateVersion: 6`) on `ctx.sessionProjections` and records mutations as `goal/change` events in the owning `Session`. Every mutation requires a live registered `Agent` and validates `GoalRef` (`id` + `revision`) for compare-and-set safety, throwing `GoalError` (`GOAL_STALE_REVISION`, `GOAL_ALREADY_EXISTS`, `GOAL_INVALID_TRANSITION`, or `GOAL_STATE_CORRUPT`) on violation. Because continuation authority is process-local, a `WeakMap<Session, GoalRuntimeState>` tracks `armed` vs `disarmed` status: `agent/created` starts `disarmed`, `disarm()` clears runtime authority without writing an event, and `resume()` rearms an `active`, `paused`, or `blocked` goal if `roundsStarted < maxGoalRounds`. `GoalService` also exposes `@Remote` methods (`get`, `edit`, `pause`, `resume`, `complete`, `clear`) via `TypertRemoteService` and emits scoped `goal/changed` and `goal/activation-changed` events.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `GoalService` (`ctx.goals`), `Config`, `goalProjectionDefinition`, and `@Remote` methods |
| [`src/domain.ts`](src/domain.ts) | Host-side `GoalOperation`, `GoalChangeMeta`, `GoalErrorCode`, `GoalMessageSource`, and `goal/changed` event |
| [`src/fold.ts`](src/fold.ts) | Strict event decoder (`decodeGoalChange`) and replay fold (`foldGoal`, `applyGoalEvent`) |
| [`src/runtime.ts`](src/runtime.ts) | `GOAL_CHANGE_VERSION`, `GoalId` brand constructor, and `GoalError` |
| [`src/types.ts`](src/types.ts) | Client-safe `GoalView`, `GoalProjection`, `GoalProjectionState`, and `goal/activation-changed` event |
| [`src/client.ts`](src/client.ts) | Browser-safe re-export of `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/goal/`](../README.md) — overview of the four-package goal family.
- [`@game-agent/goal-round-driver`](../goal-round-driver/README.md) — consumes `ctx.goals` to drive automatic continuation rounds.
- [`@game-agent/command-goal`](../command-goal/README.md) — exposes `/goal` over `ctx.goals` for human operators.
- [`@game-agent/tool-goal`](../tool-goal/README.md) — exposes `get_goal`, `create_goal`, and `update_goal` over `ctx.goals`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/goal-round-driver` and `@game-agent/tool-goal`: `@game-agent/goal` registers no tools or system-prompt sections of its own, and formats no direct LLM messages, instead storing `goal/change` events and serving `GoalView` projections to downstream plugins.

#### KV Cache effect

None directly, as `GoalService` emits no prompt sections or tool schemas; appending `goal/change` events does not alter rendered chat message history until a driver or tool injects context.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the single-goal-per-session and process-local activation design:

- **Single active goal per session**: A session holds at most one current goal slot; creating a new goal fails with `GOAL_ALREADY_EXISTS` unless the current goal is `complete` or explicitly cleared.
- **Process-local continuation activation**: `armed` state is stored in a process-local `WeakMap` and always initializes to `disarmed` on agent creation, session resume, or fork, requiring an explicit `resume()` to continue autonomously.
- **Live agent requirement for service methods**: `GoalService` mutations require the target `Agent` to be currently registered in `ctx.agents` (`GOAL_AGENT_NOT_LIVE` otherwise).
- **Subagent sessions cannot host goals**: Creating a goal on a session with `origin === 'subagent'` is rejected by the domain rules.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
