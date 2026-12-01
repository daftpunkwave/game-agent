---
description: "Advisory per-agent repeat-tool-call detector that injects escalating notice reminders into tools/post-execute decisions."
kind: "package-reference"
---

# @game-agent/repeat-tool-reminder

English | [中文](README.zh.md)

## Summary

`@game-agent/repeat-tool-reminder` breaks tool-call loops by detecting consecutive identical model-direct tool calls per `Agent` and injecting escalating reminder messages onto `tools/post-execute` decisions. Choose this plugin when you want an advisory nudge that leaves downstream tool results, blocks, and replacements intact rather than aborting execution. It tracks only model-direct calls with identical deep-key-sorted canonical arguments, excludes transparent tools via wildcard patterns, and resets each agent's chain whenever a new user message arrives on `agent/pre-step`.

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

Mount `@game-agent/repeat-tool-reminder` alongside `@game-agent/agent-loop` and `@game-agent/tools` to monitor model-direct tool calls without blocking execution or rewriting tool results.

### When to choose it

Choose `@game-agent/repeat-tool-reminder` when you want soft loop-breaking guidance injected as context while preserving tool execution outcomes and downstream post-execute policies. Avoid it—or exclude noisy tools with `exclude`—for workflows where repeating identical read-only polling calls is expected behavior.

### Minimal configuration

Mount the plugin in a profile composition (`game-agent.patch.yml`) or directly through `ctx.plugin(...)`; invalid configuration values fail loudly at plugin load time:

```yaml
- id: repeat-tool-reminder
  name: '@game-agent/repeat-tool-reminder'
  config:
    thresholds: [3, 5, 8]
    include: []
    exclude: []
    argumentsPreviewChars: 500
```

Configuration fields validated by `Config` and load-time checks in [`src/index.ts`](src/index.ts):

| Field | Type | Default | Constraints & Semantics |
|---|---|---|---|
| `thresholds` | `number[]` | `[3, 5, 8]` | Non-empty unique integers `>= 2`; sorted ascending (`thresholds[0]` triggers gentle reminder, later entries trigger detailed reminders) |
| `include` | `string[]` | `[]` | `*`-wildcard tool-name patterns to track; empty list tracks every tool |
| `exclude` | `string[]` | `[]` | `*`-wildcard tool-name patterns that neither increment nor reset the chain |
| `argumentsPreviewChars` | `number` | `500` | Integer `>= 1`; caps quoted canonical arguments in detailed reminders only (detection always compares full canonical strings) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the plugin maintains per-agent repeat chains and folds reminders onto downstream decisions; public configuration and constraints are covered in [Use this package](#use-this-package).

### Design concept

On `tools/post-execute`, `observe` ignores calls lacking `exec.agent`, nested calls (`exec.parent !== undefined`), and tools rejected by `include`/`exclude` wildcard matchers. For tracked model-direct calls—including calls denied in `tools/pre-execute`—arguments are recursively sorted by object key (`sortJsonValue`), serialized via `JSON.stringify`, and combined with `exec.name` as the chain key stored per `Agent` in a `WeakMap<Agent, Chain>`. When consecutive counts hit a threshold, the listener awaits `next()` and prepends a `UserMessage` (`source: { kind: 'repeat-tool-reminder', form: 'notice', summary }`) onto `downstream.additionalContexts`, preserving downstream `kind`, `value`, and `error`. Any `agent/pre-step` message with `source.kind === 'user'` deletes that agent's chain entry.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `Config` schema, validation, canonicalization, and `apply` listener registration |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`repeat-tool-reminder`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title |
| [`tests/repeat-tool-reminder.spec.ts`](tests/repeat-tool-reminder.spec.ts) | Integration suite verifying thresholds, wildcards, nested/denied calls, and validation errors |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [guard/ package group](../README.md) — overview of tool-call guard plugins.
- [@game-agent/tool-call-timeout-policy](../timeout-policy/README.md) — cooperative `timeoutMs` deadline enforcement on `tools/execute`.
- [@game-agent/tools](../../core/tools/README.md) — `tools/post-execute` decision hooks and `additionalContexts` contract.
- [@game-agent/agent-loop](../../core/agent-loop/README.md) — `agent/pre-step` lifecycle and user interjection handling.

-----

<a id="model-experience"></a>
## Model Experience

### `tools/post-execute` reminder injection

#### What the model sees

At `thresholds[0]`, the model receives a gentle `UserMessage` (`source.kind: 'repeat-tool-reminder'`, `form: 'notice'`) advising it to analyze the prior result and try a different approach. At each later threshold, it receives a detailed notice listing `- tool`, `- consecutive_calls`, and `- arguments` (head-truncated at `argumentsPreviewChars` with `… (+N more chars)` when longer).

#### Token effect

Adds zero tokens while calls stay below `thresholds[0]`; each threshold hit adds one `UserMessage` (~40 tokens for the gentle notice, or ~45 tokens plus up to `argumentsPreviewChars` characters for detailed notices).

#### KV Cache effect

Reminders append only to the end of the turn's message history via `additionalContexts` when a threshold is reached, keeping earlier system prompts, tool definitions, and prior messages cache-intact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Tracks only consecutive identical calls with deep-key-sorted canonical JSON equality; alternating two-tool cycles (`A -> B -> A -> B`) or slightly changing arguments reset the single-entry `Chain` and never trigger reminders.
- Operates strictly in advisory mode without inspecting tool `isError` status or vetoing calls; expected repetitive polling tools must be explicitly opted out via `exclude`.
- Assumes JSON-serializable arguments produced by the agent loop's parser and does not handle `bigint` or cyclic object graphs.
- Stores chain counters in an in-memory `WeakMap<Agent, Chain>`, so process restarts do not carry consecutive repeat counts across resumed sessions.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
