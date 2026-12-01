---
description: "Race-fenced same-session goal-round driver (goal-round-driver): drives automatic continuation rounds at agent quiescence over ctx.goals."
kind: "package-reference"
---

# @game-agent/goal-round-driver

English | [中文](README.zh.md)

## Summary

`@game-agent/goal-round-driver` is a Kernel plugin (`name = 'goal-round-driver'`) that drives automatic same-session continuation rounds for armed active goals in `@game-agent/goal`. It listens to agent, session, and goal lifecycle events, waits until an agent is idle with no competing queued prompts, flushes session durability, and submits at most one next `<goal_round>` continuation prompt. Choose this package whenever autonomous goals should advance automatically without manual follow-up turns. Competing human prompts, goal mutations, cancellation, or durability flush failures automatically fence or disarm stale rounds.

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

Mount `@game-agent/goal-round-driver` after `@game-agent/agent`, `@game-agent/goal`, and `@game-agent/session` to enable automatic continuation rounds for armed goals.

### When to choose it

Choose `@game-agent/goal-round-driver` when an active, armed goal should automatically schedule its next round after the current turn finishes. Omit it if goals are only tracked passively for human commands or external orchestration.

### Minimal configuration

Mount the plugin in Kernel YAML (it exposes no `Config` fields):

```yaml
- id: goal-round-driver
  name: '@game-agent/goal-round-driver'
```

See [`src/index.ts`](src/index.ts) for `name`, `inject`, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the driver serializes round admission and fences races; usage is covered in [Use this package](#use-this-package).

### Design concept

For each live `Agent`, the driver maintains a single-flight `DriverState` tracking any reserved `RoundAttempt` (`goalId`, `revision`, `round`, `messageId`, `content`, and phase `'queued' | 'claimed' | 'admitted'`). When `agent.status === 'idle'` and no competing input is queued, `drive()` flushes `ctx.sessions.flush(agent.session)`, rechecks that the goal is still `active` and `armed` within `roundsStarted < maxGoalRounds`, and calls `agent.followup()` with `renderGoalRoundPrompt(goal, round)` and `source: { kind: 'goal', goalId, revision, round }`. An `agent/pre-step` hook verifies `validReservation()` before allowing the step to enter and sets `startsRequestSeries: true`; stale attempts are rejected and any non-goal messages claimed alongside them are restored to `agent.inbox.nextStep`. On plugin unload, the driver disarms every live agent, cancels any active round with `{ kind: 'parent' }`, and awaits idle quiescence.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject = ['agents', 'goals', 'sessions']`, `apply()`, race fences, and teardown |
| [`src/prompt.ts`](src/prompt.ts) | `renderGoalRoundPrompt()` formatting the `<goal_round>` instruction block |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/goal/`](../README.md) — group overview of the same-session goal system.
- [`@game-agent/goal`](../goal/README.md) — `ctx.goals` domain state and `armed`/`disarmed` lifecycle.
- [`@game-agent/tool-goal`](../tool-goal/README.md) — model tools used inside driven rounds to complete or block a goal.
- [`@game-agent/agent`](../../core/agent/README.md) — `agent/pre-step`, `agent/turn-end`, and inbox primitives used by the driver.

-----

<a id="model-experience"></a>
## Model Experience

### `<goal_round>` continuation prompt

#### What the model sees

At the start of each automatic round, the driver submits one `user/message` rendered by `renderGoalRoundPrompt()` wrapped in `<goal_round>...</goal_round>`, stating the JSON-serialized `Objective`, current `Round: N/maxGoalRounds`, and instructions to verify workspace state, gather completion evidence before marking complete, or leave the goal active if work remains.

#### Token effect

Adds one compact user message per autonomous continuation round (the objective string plus fixed instructions), plus `startsRequestSeries: true` on the `agent/pre-step` decision so the request series boundary is explicitly recorded.

#### KV Cache effect

Each automatic round appends a new `user/message` at the tail of the session transcript, preserving the earlier system prompt and prior turn prefix in the KV Cache across consecutive rounds.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the driver's fail-closed race fencing and single-flight design:

- **Requires `ctx.sessions.flush()` before reserving a round**: If the durability checkpoint throws or rejects, the driver logs a warning, disarms the goal, and skips scheduling the next round.
- **Pre-step rejection blocks the goal**: If a downstream `agent/pre-step` hook returns `{ kind: 'reject' }` for a valid goal round, the driver transitions the goal to `blocked` with code `prompt-rejected`.
- **Single-flight per live agent**: The driver never schedules a second automatic round while a round is queued, claimed, admitted, or while competing non-goal input is present in the agent inbox.
- **Disarms all existing agents on load and unload**: Mounting the driver disarms any already-registered agents, and unloading the plugin disarms every agent and cancels in-flight driven turns with `{ kind: 'parent' }`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
