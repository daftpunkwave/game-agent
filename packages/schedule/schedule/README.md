---
description: "Host-wide durable reminder service (ctx.schedule): manages scheduled tasks across sessions with RFC 5545 rrule support, delivery history, and @Remote APIs."
kind: "package-reference"
---

# @game-agent/schedule

English | [中文](README.zh.md)

## Summary

`@game-agent/schedule` provides the `ctx.schedule` (`ScheduleService`) plugin for host-wide durable reminders and recurring task delivery. Tasks persist in `ctx.storageDomain` (`scheduleDomain`), support RFC 5545 `rrule` and legacy timing formats (`after`, `at`, `every`, `daily`, `weekly`, `cron`), and deliver prompts to an existing `session`, a sticky `new_once` session, or a fresh `new` session per occurrence. Choose this package whenever scheduled tasks must outlive individual sessions or serve `@game-agent/tool-schedule` and remote UIs. After downtime, only the latest missed occurrence is delivered, and `new`/`new_once` targets require `ctx.sessionController`.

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

Mount `@game-agent/schedule` once at the host root alongside `agents`, `sessions`, `storageDomain`, and `sessionPersistence` to expose `ctx.schedule` and its `@Remote` methods.

### When to choose it

Choose `@game-agent/schedule` when scheduled tasks belong to the host deployment and must survive session closure, restart, and cross-session inspection. For model-facing tools over `ctx.schedule`, also mount [`@game-agent/tool-schedule`](../tool-schedule/README.md).

### Minimal configuration

Mount `@game-agent/schedule` in Kernel YAML with optional retention and session-creation throttling settings:

```yaml
- id: schedule
  name: '@game-agent/schedule'
  config:
    deliveryHistoryDays: 30
    deliveryHistoryRecords: 200
    newSessionIntervalSeconds: 60
```

| Field | Type | Default | Description |
|---|---|---|---|
| `deliveryHistoryDays` | `number` | `30` | Retention window in days (`1`–`3650`) pruned on delivery acknowledgment (`lastDelivery` always stays) |
| `deliveryHistoryRecords` | `number` | `200` | Maximum retained delivery records per task (`1`–`10000`) |
| `newSessionIntervalSeconds` | `number` | `60` | Minimum interval in seconds (`60`–`604800`) between deliveries of a `new`-target task |

See [`src/index.ts`](src/index.ts) for `ScheduleService`, `Config`, and `@Remote` contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how durable storage, serialized mutations, and timer delivery work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`ScheduleService` opens `scheduleDomain` via `ctx.storageDomain` and serializes every create, edit, delete, and delivery acknowledgment through a FIFO promise chain (`serialize()`). A single-timer `ScheduleRuntime` computes the next wake time across active tasks (clamping Node `setTimeout` delays at `MAX_TIMER_DELAY_MS`), batches due recurring `session` deliveries where applicable, and resolves target agents through the `schedule/resolve-agent` waterfall or optional `ctx.sessionController`. Management operations (`create`, `edit`) inject `[SCHEDULE CHANGE]` notices into involved live sessions other than the actor, emit `schedule/changed`, and hook `workspace/session-activity` and `workspace/session-stop` so archiving a session stops its active reminders.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ScheduleService` (`ctx.schedule`), `Config`, `@Remote` endpoints, and archive hooks |
| [`src/runtime.ts`](src/runtime.ts) | `ScheduleRuntime` single-timer scheduler, delivery floor, and agent activation |
| [`src/domain.ts`](src/domain.ts) | `rrule` and legacy timing parsers, occurrence selection, and reminder framing |
| [`src/storage.ts`](src/storage.ts) | `scheduleDomain` and `scheduleTaskSchema` persisted table definition |
| [`src/delivery-history.ts`](src/delivery-history.ts) | Retention-bounded delivery history append and cursor pagination |
| [`src/update.ts`](src/update.ts) | `createScheduleRecord()` and `updateScheduleRecord()` timing construction |
| [`src/types.ts`](src/types.ts) | `ScheduleRecord`, `ScheduleCatalogEntry`, `ScheduleEditRequest`, and `schedule/changed` |
| [`src/client.ts`](src/client.ts) | Browser-safe re-export of `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/schedule/`](../README.md) — group overview of the schedule family.
- [`@game-agent/tool-schedule`](../tool-schedule/README.md) — model-facing tools (`schedule_create`, `schedule_list`, `schedule_view`, `schedule_edit`).
- [`@game-agent/storage-domain`](../../storage/storage-domain/README.md) — underlying durable storage domain service.
- [`@game-agent/session`](../../core/session/README.md) — session log receiving delivered reminders and change notices.

-----

<a id="model-experience"></a>
## Model Experience

### Scheduled reminder delivery and `[SCHEDULE CHANGE]` notices

#### What the model sees

When a scheduled task fires, `ScheduleRuntime` submits a framed `user/message` (`source: { kind: 'schedule' }`) rendered by `renderReminderFraming()` or `renderRecurringReminderBatchFraming()` into the target session. When a task is created, edited, or deleted outside an involved live session, `ScheduleService` injects a `[SCHEDULE CHANGE]` notice marking `schedule_title_json` as untrusted display content.

#### Token effect

Each delivered occurrence appends one framed reminder message (or one batched message for co-scheduled recurring `session` tasks), and out-of-session edits inject one compact `[SCHEDULE CHANGE]` notice without opening a turn on their own.

#### KV Cache effect

Idle sessions do not experience prompt churn until a reminder fires or an injected `[SCHEDULE CHANGE]` notice joins the next step; neither modifies the system prompt prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect latest-only delivery, session-creation boundaries, and subagent restrictions:

- **Latest-only catch-up after downtime**: Missed occurrences during downtime or while a `session` / `new_once` delivery is still running are collapsed so only the latest passed occurrence is delivered.
- **Target creation requires `ctx.sessionController`**: Tasks targeting `new` or `new_once` fail validation (`invalid_rule`) if no `sessionController` service is available on the host.
- **Subagent sessions cannot receive deliveries**: Targeting a live or stored session with `delegationDepth > 0` fails with `subagent_session`.
- **Minimum 60-second recurrence spacing**: Fixed-interval (`every`) and `new`-target deliveries enforce at least `MIN_EVERY_INTERVAL_SECONDS` (`60` seconds), and `RRULE` omits `SECONDLY` with `COUNT <= 1000`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
