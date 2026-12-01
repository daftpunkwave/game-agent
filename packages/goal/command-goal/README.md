---
description: "Human-facing /goal slash command plugin (command-goal) over ctx.goals for creating, editing, pausing, resuming, and clearing same-session goals."
kind: "package-reference"
---

# @game-agent/command-goal

English | [中文](README.zh.md)

## Summary

`@game-agent/command-goal` is a Kernel plugin (`name = 'command-goal'`) that registers the `/goal` slash command on `ctx.commands` over `ctx.goals`. Operators can inspect the active goal (`/goal`), create one (`/goal <objective>`), edit its objective (`/goal edit <objective>`), pause, resume, or clear it, and attach reference files alongside `/goal <objective>` or `/goal edit <objective>`. Choose this package when human users need explicit CLI or UI command control over same-session goals. Attachments submitted with non-create/non-edit subcommands or invalid state transitions return user-facing error messages.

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

Mount `@game-agent/command-goal` alongside `@game-agent/commands` and `@game-agent/goal` to expose `/goal` to interactive command adapters.

### When to choose it

Choose `@game-agent/command-goal` when operators need deterministic slash-command control over same-session goals without relying on the model to call `create_goal` or `update_goal`. Use [`@game-agent/tool-goal`](../tool-goal/README.md) alongside it when the model also manages goals.

### Minimal configuration

Mount the plugin in Kernel YAML (it defines no `Config` fields):

```yaml
- id: command-goal
  name: '@game-agent/command-goal'
```

Supported subcommands registered by [`src/index.ts`](src/index.ts):

| Command | Action |
|---|---|
| `/goal` | Show current goal status, objective, round count, activation, and valid next commands |
| `/goal <objective>` | Create a new goal (allowed when none exists or current goal is `complete`) |
| `/goal edit <objective>` | Update the objective (or replace a `complete` goal with a new one) |
| `/goal pause` | Pause the active goal and disarm continuation |
| `/goal resume` | Resume and arm an active-disarmed, paused, or blocked goal |
| `/goal clear` | Clear the current goal slot |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `/goal` parses input and interacts with `ctx.goals`; usage is covered in [Use this package](#use-this-package).

### Design concept

`apply(ctx)` registers a single command (`definitionId: '@game-agent/command-goal'`, `name: 'goal'`, `attachments: true`) on `ctx.commands`. `parseGoalCommand` treats `clear`, `pause`, `resume`, and `edit <objective>` case-insensitively as control verbs and interprets any other non-empty text as a new objective. When composer attachments are present on `create` or `edit`, `submitObjectiveAttachments` queues them via `invocation.agent.followup()` as a `user/message` (`source: { kind: 'user' }`) ahead of the next round so `@game-agent/goal` never stores attachment state. Domain `GoalError` exceptions other than `GOAL_STATE_CORRUPT` are formatted as friendly command errors directing the operator to `/goal`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject = ['commands', 'goals']`, command parser, attachment forwarding, and `apply()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/goal/`](../README.md) — group overview of the same-session goal system.
- [`@game-agent/goal`](../goal/README.md) — underlying `ctx.goals` state machine and compare-and-set service.
- [`@game-agent/tool-goal`](../tool-goal/README.md) — model-facing counterpart (`get_goal`, `create_goal`, `update_goal`).

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `submitObjectiveAttachments()`: `/goal` registers no model tools or system-prompt sections, and only submits a `user/message` containing `'Reference attachments for the goal objective.'` when the operator attaches files to `/goal <objective>` or `/goal edit <objective>`.

#### KV Cache effect

None during normal `/goal` inspection or control; attaching files on create or edit appends one ordinary `user/message` to the transcript without altering the system prompt prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints follow the `/goal` parser grammar and `ctx.goals` rules:

- **Reserved control keywords**: Plain objectives literally equal to `clear`, `pause`, `resume`, or starting with `edit ` are parsed as control subcommands rather than objective text.
- **Attachments restricted to create and edit**: Passing attachments with `/goal`, `/goal pause`, `/goal resume`, or `/goal clear` is rejected with a command error.
- **No direct round-limit flag in `/goal`**: `/goal` creates and edits objectives using `ctx.goals` defaults without syntax for setting `maxGoalRounds`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
