---
description: "Model-facing goal tools plugin (tool-goal) registering get_goal, create_goal, and update_goal with execution-time turn authority checks."
kind: "package-reference"
---

# @game-agent/tool-goal

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-goal` is a Kernel plugin (`name = 'tool-goal'`) that registers `get_goal`, `create_goal`, and `update_goal` on `ctx.tools` plus a `tool:goal` policy section on `ctx.systemPrompt`. Every call authenticates the live calling agent and open-turn event cut: `create_goal`, `edit`, `pause`, and `resume` require a direct top-level human message, while `complete` and `blocked` are also allowed inside the goal's exact admitted continuation round. Choose this package when models should infer, inspect, or conclude same-session goals. Terminal autonomous updates inject `<goal_complete>` or `<goal_blocked>` wrap-up context so the model delivers one closing message.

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

Mount `@game-agent/tool-goal` alongside `@game-agent/agent`, `@game-agent/goal`, `@game-agent/tools`, and `@game-agent/system-prompt` so an Agent can manage same-session goals via tools.

### When to choose it

Choose `@game-agent/tool-goal` when the model should be able to read goals, infer long-running goals from direct human requests, or mark autonomous goals `complete` or `blocked`. Omit it if goals are managed exclusively by human `/goal` commands in [`@game-agent/command-goal`](../command-goal/README.md).

### Minimal configuration

Mount `@game-agent/tool-goal` in Kernel YAML with an optional minimum round threshold before self-reporting `blocked`:

```yaml
- id: tool-goal
  name: '@game-agent/tool-goal'
  config:
    blockedAfterConsecutiveRounds: 3
```

| Field | Type | Default | Description |
|---|---|---|---|
| `blockedAfterConsecutiveRounds` | `number` | `3` | Positive safe-integer minimum admitted rounds required before `update_goal` allows `action: 'blocked'` in an autonomous goal round |

See [`src/index.ts`](src/index.ts) for `Config`, tool schemas, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how authority verification and wrap-up deferral work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`apply(ctx, config)` registers the `tool:goal` prompt section (`TOOL_GOAL` order, with retirement text) and three tools (`get_goal`, `create_goal`, `update_goal`). `goalToolExecution()` verifies that `exec.agent` is live in `ctx.agents`, currently `running`, matches `ctx.agents.currentInitiator()`, and has an open turn in `ctx.agents.turnBoundaryOf(agent.session)`. `requireDirectHuman()` checks the open turn suffix for a root-session `user/message` with `source.kind === 'user'`, rejecting subagent sessions and autonomous rounds for `create_goal`, `edit`, `pause`, and `resume` (`update_goal` also blocks resuming a `paused` goal so only the human user resumes paused goals). `completionAuthority()` permits `complete` and `blocked` during either a direct human turn or the matching `goal/round` message, enforcing `blockedAfterConsecutiveRounds` on autonomous `blocked` calls and calling `exec.deferContext()` with `renderWrapupContext()` so the model writes a grounded closing message before stopping.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `tool:goal` prompt section, and tool registrations |
| [`src/authority.ts`](src/authority.ts) | `goalToolExecution()`, `requireDirectHuman()`, and `completionAuthority()` |
| [`src/wrapup.ts`](src/wrapup.ts) | `renderWrapupContext()` generating `<goal_complete>` and `<goal_blocked>` instructions |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/goal/`](../README.md) — group overview of the same-session goal system.
- [`@game-agent/goal`](../goal/README.md) — underlying `ctx.goals` state machine and compare-and-set service.
- [`@game-agent/goal-round-driver`](../goal-round-driver/README.md) — automatic continuation driver whose rounds satisfy `completionAuthority`.
- [`@game-agent/command-goal`](../command-goal/README.md) — human `/goal` command counterpart.

-----

<a id="model-experience"></a>
## Model Experience

### `get_goal`, `create_goal`, `update_goal`, and `tool:goal`

#### What the model sees

The model receives the `tool:goal` system-prompt guidance (naming the `blockedAfterConsecutiveRounds` threshold and resume/completion policy), JSON schemas for `get_goal`, `create_goal`, and `update_goal`, compact JSON tool results (`{ goal: null }` or `{ goal: { id, revision, objective, phase, roundsStarted, maxGoalRounds, blockedReason? }, activation }`), and deferred `<goal_complete>` or `<goal_blocked>` wrap-up context on terminal autonomous updates.

#### Token effect

Adds three lightweight JSON tool schemas and one short `tool:goal` guidance paragraph to the prompt, plus compact JSON payloads on calls and one `<goal_complete>` or `<goal_blocked>` block when an autonomous round finishes.

#### KV Cache effect

Tool definitions and the `tool:goal` section sit stably in the prompt prefix across turns while the plugin stays mounted, preserving KV Cache reuse until the toolset is modified or retired.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints enforce strict execution-time authority over goal mutations:

- **Paused goals cannot be resumed by the model**: `update_goal` with `action: 'resume'` rejects `phase === 'paused'` goals with `GOAL_TOOL_RESUME_PAUSED`; the human operator must resume paused goals via `/goal resume` or UI controls.
- **No direct clear tool**: Models can `edit`, `pause`, `complete`, or `blocked` a goal, whereas clearing the goal slot belongs to host/human `GoalService.clear` or `/goal clear`.
- **Subagent sessions cannot mutate goals**: `requireDirectHuman` rejects `session.header.origin === 'subagent'`, and `completionAuthority` rejects calls outside a matching goal round.
- **Minimum round threshold for `blocked`**: Autonomous rounds cannot mark a goal `blocked` until `roundsStarted >= blockedAfterConsecutiveRounds`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
