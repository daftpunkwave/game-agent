---
description: "Model-facing todo_write tool and todos session projection storing last-write-wins task lists in the event-sourced session log."
kind: "package-reference"
---

# @game-agent/tool-todo

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-todo` registers the `todo_write` tool and the `todos` session projection so an agent can maintain a visible multi-step checklist. Every call validates trimmed unique task lines and replaces the full list by appending a `todo/write` event to the calling agent's session. Deployments must set `allowParallelInProgress` to either permit multiple concurrent `in_progress` items or enforce a single active task. Non-agent callers without an owning session are rejected with `ToolContextUnavailableError`.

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

Mount `@game-agent/tool-todo` in any kernel profile or plugin context that already provides `tools` and `sessionProjections`.

### When to choose it

Choose this package when agents execute multi-step tasks and operators or UI surfaces need a turn-scoped progress checklist derived from durable session events. Skip it in headless single-step deployments where no UI observes `todos` projections, or use `@game-agent/goal` when tasks must persist across separate turns and automated goal rounds.

### Minimal configuration

Mount the plugin in `game-agent.patch.yml` (as `@game-agent/base` does) or programmatically via `ctx.plugin(...)`; `allowParallelInProgress` is mandatory and has no default:

```yaml
- id: tool-todo
  name: '@game-agent/tool-todo'
  config:
    allowParallelInProgress: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `allowParallelInProgress` | `boolean` | Required | When `true`, allows multiple `in_progress` items for parallel work; when `false`, rejects calls with more than one `in_progress` item and adjusts the tool description. |

See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for the `Config` schema, `TodoItem` type, and client-safe `./client` re-exports.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin combines a schema-validated `tools` registration with a last-write-wins `sessionProjections` unit backed by log-only `todo/write` session events.

### Design concept

- **Whole-list validation**: `toTodoList()` trims each `content` string, rejects empty or duplicate items with `ToolArgsError`, enforces `additionalProperties: false` via parameter schema, and enforces at most one `in_progress` item when `allowParallelInProgress` is `false`.
- **Log-only session persistence**: `todo_write` calls `exec.agent.session.append('todo/write', { todos })` without `surfaceOp`, so replay preserves the checklist while `session.deriveMessages()` remains untouched.
- **Projection lifecycle**: The `todos` projection (`stateVersion: 2`, `summary: false`) initializes to `null`, overwrites state on `'todo/write'`, and resets to `null` on `'turn/start'` while keeping the finished list visible at `'turn/end'`.
- **Type split**: [`src/types.ts`](src/types.ts) owns `SessionEventMap` and `SessionProjectionMap` augmentations, and [`src/client.ts`](src/client.ts) re-exports them as `./client` without pulling `zod` or `@game-agent/tools` into browser bundles.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name`, `inject`, `Config`, `apply`), `todo_write` tool, and `todos` projection registration |
| [`src/types.ts`](src/types.ts) | `TodoItem` interface and `SessionEventMap` / `SessionProjectionMap` type augmentations |
| [`src/client.ts`](src/client.ts) | Pure type-only `./client` entry for browser consumers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Todo Group Overview](../README.md) — group summary and related session tools.
- [`@game-agent/tools`](../../core/tools/README.md) — tool registration (`defineTool`), argument validation, and execution context.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — manages projection state registration, versioning, and wire delivery.
- [`@game-agent/session`](../../core/session/README.md) — append-only event log storing `todo/write` snapshots.

-----

<a id="model-experience"></a>
## Model Experience

### todo_write

#### What the model sees

The model receives the `todo_write` tool accepting a required `todos` array of `{ content, status }` (`'pending' | 'in_progress' | 'completed'`), with description guidance reflecting `allowParallelInProgress` and returning a rendered text summary (`Updated todo list: <n> pending, <n> in progress, <n> completed.`).

#### Token effect

Adds the `todo_write` parameter and output JSON schemas to the tool list plus one tool-call and tool-result pair per update; `todo/write` session events are log-only UI records and add zero tokens to derived conversation history.

#### KV Cache effect

The `todo_write` tool schema and description stay constant for a given `allowParallelInProgress` setting, preserving the static tool-declaration prefix across turns while tool invocations append only at the conversation tail.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts) and [`tests/tool-todo.spec.ts`](tests/tool-todo.spec.ts):

- `allowParallelInProgress` has no schema default and must be explicitly supplied in plugin configuration.
- `todo_write` always performs full-list replacement (`last-write-wins`); partial diffs or item IDs are not supported, and callers must pass unique trimmed `content` strings.
- Invocations without `exec.agent` (non-agent callers lacking an owning session) fail with `ToolContextUnavailableError` (`TOOL_CONTEXT_UNAVAILABLE`).
- The `todos` session projection resets to `null` at every `'turn/start'` event and is excluded from Session summary payloads (`summary: false`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
