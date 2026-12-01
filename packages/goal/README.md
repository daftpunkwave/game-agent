---
description: "The goal package group: event-sourced same-session goal state, race-fenced round driver, /goal slash command, and model-facing goal tools under packages/goal/."
kind: "package-group"
---

# goal/ — Same-Session Goals

English | [中文](README.zh.md)

## Summary

The `goal` package group implements persisted, multi-round autonomous objectives bound to a single session log. `@game-agent/goal` owns the event-sourced `goal/change` state, compare-and-set revisions, and process-local continuation activation (`armed` or `disarmed`), while `@game-agent/goal-round-driver` schedules automatic continuation rounds at whole-agent quiescence. Human operators control goals via `/goal` in `@game-agent/command-goal`, and models manage or conclude goals through authority-checked tools in `@game-agent/tool-goal`. All durable goal state lives inside the owning session without external sidecar databases.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These four plugins split durable goal storage, automatic round driving, human commands, and model tools across explicit service and authority boundaries.

| Package | Service / Plugin | Role |
|---|---|---|
| [`goal/`](goal/README.md) | `ctx.goals` (`GoalService`) | Event-sourced goal projection, compare-and-set mutations, and `armed`/`disarmed` runtime activation |
| [`goal-round-driver/`](goal-round-driver/README.md) | `goal-round-driver` | Automatic same-session round scheduler and race fence over `ctx.agents`, `ctx.goals`, and `ctx.sessions` |
| [`command-goal/`](command-goal/README.md) | `command-goal` | Human `/goal` slash command with attachment forwarding and phase-aware hints |
| [`tool-goal/`](tool-goal/README.md) | `tool-goal` | Model-facing `get_goal`, `create_goal`, and `update_goal` tools with execution-time authority checks |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/agent`](../core/agent/README.md) — agent registry, turn boundaries, and lifecycle events consumed by goal plugins.
- [`@game-agent/session`](../core/session/README.md) — append-only session log storing durable `goal/change` events.
- [Session Subsystem](../../docs/subsystems/session.md) — durable session persistence and replay projection architecture.

<a id="dev-note"></a>
## Dev Note

None.
