---
description: "The todo package group: model-facing task list management persisted as whole-list session events."
kind: "package-group"
---

# todo/ — Session Todo List Management

English | [中文](README.zh.md)

## Summary

The `todo/` package group provides a single plugin package, [`@game-agent/tool-todo`](tool-todo/README.md), that lets kernel-loop agents track multi-step work in an append-only session log. It registers the `todo_write` model tool and the `todos` session projection so user interfaces can render live and replayed task checklists without polluting derived LLM message history. Deployments explicitly configure whether multiple tasks may be `in_progress` simultaneously. Standalone non-agent calls without an owning session cannot write todo state.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

This group contains one package owning both the model tool and its session projection schema:

| Package | Role |
|---|---|
| [`tool-todo/`](tool-todo/README.md) | Registers the `todo_write` tool, `todo/write` session event, and `todos` session projection |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — covers turn context, goals, scheduling, and task-list tools across sessions.
- [`@game-agent/session`](../core/session/README.md) — append-only event log storing `todo/write` events.
- [`@game-agent/session-projection`](../session/session-projection/README.md) — projection registry hosting the `todos` projection unit.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
