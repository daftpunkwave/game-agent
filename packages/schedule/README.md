---
description: "The schedule package group: host-wide durable recurring/one-shot reminders and model-facing schedule tools under packages/schedule/."
kind: "package-group"
---

# schedule/ — Host-Wide Scheduled Tasks

English | [中文](README.zh.md)

## Summary

The `schedule` package group provides durable, host-wide timed reminders and recurring task delivery across sessions. `@game-agent/schedule` owns `ctx.schedule` (`ScheduleService`), persisted task storage in `@game-agent/storage-domain`, RFC 5545 `rrule` and legacy timing evaluation, single-timer scheduling, and delivery history retention. `@game-agent/tool-schedule` exposes `schedule_create`, `schedule_list`, `schedule_view`, and `schedule_edit` to top-level models with explicit authorization guidance and subagent refusal. Tasks outlive individual sessions, deliver to existing or newly created sessions, and cancel automatically when a targeted session is archived.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These two plugins separate host-wide durable task scheduling from model-facing tool registration and scope filtering.

| Package | Service / Plugin | Role |
|---|---|---|
| [`schedule/`](schedule/README.md) | `ctx.schedule` (`ScheduleService`) | Durable host-wide reminder storage, `ScheduleRuntime` timer, `@Remote` APIs, and archive admission hooks |
| [`tool-schedule/`](tool-schedule/README.md) | `tool-schedule` | Model-facing `schedule_create`, `schedule_list`, `schedule_view`, and `schedule_edit` tools with `tool:schedule` guidance |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/storage-domain`](../storage/storage-domain/README.md) — durable table storage backing `scheduleDomain`.
- [`@game-agent/agent`](../core/agent/README.md) — live agent registry and followup/inject delivery targets.
- [`@game-agent/session`](../core/session/README.md) — session logs receiving scheduled reminder messages and change notices.

<a id="dev-note"></a>
## Dev Note

None.
