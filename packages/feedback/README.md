---
description: "The feedback package group: session-level /feedback command and Remote service alongside per-assistant-message ratings, notes, and optimistic concurrency."
kind: "package-group"
---

# feedback/ — Session and Message Feedback

English | [中文](README.zh.md)

## Summary

The `feedback` group captures human ratings, categories, and free-text notes against agent sessions without modifying model prompts or `session.surface`. `@game-agent/command-feedback` records session-level `feedback/record` events via the `/feedback` command, `recordFeedback`, and `ctx.sessionFeedback`. `@game-agent/message-feedback` exposes `ctx.messageFeedback` to list, put, and delete per-assistant-message feedback with compare-and-set version checks across both live and cold persisted sessions. Both packages append log-only events that downstream telemetry plugins can treat as user review authorization.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Mount `@game-agent/command-feedback` for `/feedback` and session-level remarks, and mount `@game-agent/message-feedback` when UI or RPC surfaces manage per-message ratings:

| Package | Entry / `ctx` key | Role |
|---|---|---|
| [`command-feedback/`](command-feedback/README.md) | `ctx.sessionFeedback`, `command-feedback` | Fixed `FEEDBACK_CATEGORIES`, log-only `feedback/record` event, `sessionFeedback.record` Remote, and `/feedback <text>` |
| [`message-feedback/`](message-feedback/README.md) | `ctx.messageFeedback` | Cold/live per-message `list`/`put`/`delete` Remote service with `ifVersion` concurrency and `feedback/committed` event |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — cross-package view of session logs, telemetry authorization, and interactive commands.
- [`@game-agent/session`](../core/session/README.md) — append-only session event store hosting `feedback/*` events.
- [`@game-agent/commands`](../interaction/commands/README.md) — slash-command registry hosting `/feedback`.
- [`@game-agent/session-telemetry-otel`](../session/session-telemetry-otel/README.md) — telemetry exporter gated on user feedback consent.

<a id="dev-note"></a>
## Dev Note

None.
