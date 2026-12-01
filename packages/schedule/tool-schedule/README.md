---
description: "Model-facing schedule tools plugin (tool-schedule): registers schedule_create, schedule_list, schedule_view, and schedule_edit over Host ctx.schedule."
kind: "package-reference"
---

# @game-agent/tool-schedule

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-schedule` is a Kernel plugin (`name = 'tool-schedule'`) that registers `schedule_create`, `schedule_list`, `schedule_view`, and `schedule_edit` on `ctx.tools` plus a `tool:schedule` authorization section on `ctx.systemPrompt`. Tools are mounted inside an agent or preset scope and bind dynamically when `ctx.schedule` becomes available. Choose this package when root agents should create, inspect, pause, resume, or delete host-wide scheduled tasks via RFC 5545 `rrule` expressions. Delegated subagents are refused at execution time (`subagent_session`), and `schedule_list`/`schedule_view` are concurrency-safe reads.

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

Mount `@game-agent/tool-schedule` in an agent or preset scope alongside `@game-agent/tools`, `@game-agent/system-prompt`, and a host `@game-agent/schedule` provider.

### When to choose it

Choose `@game-agent/tool-schedule` when top-level models need tool access to create or edit host-wide reminders. It stays inert if `ctx.schedule` is absent from the deployment.

### Minimal configuration

Mount `@game-agent/tool-schedule` in Kernel YAML (it exposes no `Config` fields):

```yaml
- id: tool-schedule
  name: '@game-agent/tool-schedule'
```

Registered tools in [`src/index.ts`](src/index.ts):

| Tool | Concurrency safe | Purpose |
|---|---|---|
| `schedule_create` | No | Create a task with `title`, `prompt`, `rrule` (`DTSTART` + `RRULE`), and `target` (`this_session`, `new_once`, or `new`) |
| `schedule_list` | Yes | Paginate host-wide tasks filtered by `active`, `limit` (`1`–`500`), and `offset` |
| `schedule_view` | Yes | Inspect one task by `id` (returns task or `schedule_not_found`) |
| `schedule_edit` | No | Update (`title`, `prompt`, `rrule`, `target`, `active`) or delete a task with optional `expectedUpdatedAt` conflict check |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how scope binding, model payload shaping, and error filtering work; usage is covered in [Use this package](#use-this-package).

### Design concept

`apply(ctx)` waits for `ctx.schedule` via `ctx.inject(['schedule'], registerScheduleTools)`. It registers a dynamic `tool:schedule` system-prompt section (`MANAGEMENT_AUTHORIZATION`, active whenever `schedule_create` or `schedule_edit` is present in scope) and reads `ctx.schedule.deliveryLimits().newSessionIntervalSeconds` once to embed the configured `new`-target spacing in `schedule_create`'s `target` parameter description. `runForCaller()` enforces an active `exec.agent` and rejects delegated subagents (`delegationDepthOf(agent) > 0`) with `subagent_session`. `modelTask()` strips host-only bookkeeping (`involvedSessionIds`, `createdAt`, `executionActive`, `deliveryFloorEndsAt`) and computes `scheduledAtLocal` via `formatScheduleLocalTime()`. Unexpected errors collapse to `internal_error`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `apply()`, `tool:schedule` guidance, tool schemas, and `runForCaller()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/schedule/`](../README.md) — group overview of the schedule family.
- [`@game-agent/schedule`](../schedule/README.md) — underlying `ctx.schedule` service, storage, and timer runtime.
- [`@game-agent/tools`](../../core/tools/README.md) — `ToolsService` registration and concurrency scheduling.
- [`@game-agent/system-prompt`](../../core/system-prompt/README.md) — `tool:schedule` prompt section registry.

-----

<a id="model-experience"></a>
## Model Experience

### `schedule_create`, `schedule_list`, `schedule_view`, `schedule_edit`, and `tool:schedule`

#### What the model sees

The model sees the `tool:schedule` authorization rule (create or modify only on explicit user request), JSON schemas for all four tools including the RFC 5545 `rrule` subset rules and `target` choices (`this_session`, `new_once`, `new`), and compact JSON responses (`ModelTask` with `scheduledAt` and `scheduledAtLocal`, paginated lists, or `{ code, message }` errors).

#### Token effect

The detailed `RRULE_HELP` and `target` parameter descriptions add moderate schema tokens whenever the tools are admitted, while tool outputs omit internal host tracking arrays to stay compact.

#### KV Cache effect

Tool schemas and the `tool:schedule` prompt section remain static across turns for the lifetime of the scope, preserving KV Cache prefix reuse.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect subagent isolation, host-scope visibility, and RFC 5545 subset boundaries:

- **Delegated subagents are refused**: Even if a preset exposes the tools, `runForCaller` returns `subagent_session` whenever `delegationDepthOf(agent) > 0`.
- **Host-wide visibility across sessions**: `schedule_list`, `schedule_view`, and `schedule_edit` operate across all tasks on the host by `id`, not scoped solely to the calling session.
- **No delivery-history tool**: Models can read `lastDelivery` on a task via `schedule_view` or `schedule_list`, while full paginated `history()` remains a `ScheduleService` / `@Remote` API.
- **Requires `ctx.schedule` to activate**: If no `schedule` service is mounted on the host, `apply()` leaves all four tools unregistered.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
