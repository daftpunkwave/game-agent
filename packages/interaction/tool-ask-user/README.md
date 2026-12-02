---
description: "Model-facing ask_user_question tool consumer over ctx.userQuestions supporting blocking legacy and timed continuation modes."
kind: "package-reference"
---

# @game-agent/tool-ask-user

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-ask-user` registers the model-facing `ask_user_question` tool over [`ctx.userQuestions`](../user-questions/README.md) (`inject = ['tools', 'userQuestions']`). In `legacy` mode, the tool pauses until an interactive UI listener answers the human prompt; in `timed` mode (`src/timed.ts`), a timeout limit (`default 120s`, or `-1` to wait indefinitely) returns skipped guidance so autonomous sessions can continue safely.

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

Enable `@game-agent/tool-ask-user` when an agent should ask human operators structured clarifying questions mid-turn. Choose `mode: timed` for unattended or long-running agents where blocking indefinitely is undesirable, or `mode: legacy` when human feedback is strictly mandatory before continuing.

### Minimal configuration

`@game-agent/tool-ask-user` exports `name`, `inject`, `Config`, and `apply` in [`src/index.ts`](src/index.ts):

```yaml
- id: tool-ask-user
  name: '@game-agent/tool-ask-user'
  config:
    mode: legacy
    timeout: 120
```

| Field | Default | Purpose |
|---|---|---|
| `mode` | `'legacy'` | `'legacy'` blocks until answered; `'timed'` uses `registerTimedAskUser` with timeout continuation |
| `timeout` | `120` | Foreground wait seconds before automatic continuation in `'timed'` mode (`-1` waits indefinitely) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Calling `apply` branches on `config.mode` once at mount time so only one `ask_user_question` schema and executor is registered into `ctx.tools`. Both modes delegate user dispatch through `ctx.userQuestions`, while `timed.ts` exposes bounded wait timing and `skippedAnswerGuidance` when a human does not reply before the deadline.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'tool-ask-user'`), `Config`, and blocking `ask_user_question` tool |
| [`src/timed.ts`](src/timed.ts) | `registerTimedAskUser` and `skippedAnswerGuidance` timed continuation mode |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of human interaction and approval seams.
- [`@game-agent/user-questions`](../user-questions/README.md) — underlying `ctx.userQuestions` service and `user-questions/request` waterfall.
- [`@game-agent/tools`](../../core/tools/README.md) — `ctx.tools` registry executing `ask_user_question`.

-----

<a id="model-experience"></a>
## Model Experience

### `ask_user_question` tool (`apply`)

#### What the model sees

The model sees the `ask_user_question` tool schema (`questions` array with structured options) in its offered tool catalog and receives user selections or `skippedAnswerGuidance` back as standard tool results.

When `ctx.userQuestions` answers an expired blocking question by its `onTimeout` rule, the result also carries `auto: "timeout"` and a `message` stating that the deployment chose the answers, that they are not the user's choice, and that they are never permission.

#### Token effect

Contributes a single JSON Schema tool definition (~150-220 tokens) to the step tool table plus concise selected-answer text in tool result turns.

#### KV Cache effect

The tool schema stays fixed per mounted scope (`legacy` or `timed`) across turns, preserving tool-table prefix caching.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Tool behavior depends on active UI responders:

- Requires an active answerer subscribed to `ctx.userQuestions` (`user-questions/request`); otherwise questions fail, remain pending past the timed wait, or settle by the service's `onTimeout` rule when `ctx.userQuestions` has a `timeoutMs`.
- Switching between `legacy` and `timed` requires re-mounting the plugin with updated `Config`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
