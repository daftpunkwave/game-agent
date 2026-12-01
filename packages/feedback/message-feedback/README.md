---
description: "Canonical session-log feedback service (ctx.messageFeedback) for rating, annotating, listing, and deleting per-assistant-message feedback with ifVersion optimistic concurrency."
kind: "package-reference"
---

# @game-agent/message-feedback

English | [中文](README.zh.md)

## Summary

`@game-agent/message-feedback` mounts `MessageFeedbackService` (`ctx.messageFeedback`) to store positive or negative ratings, categories, and byte-bounded notes for finalized assistant messages. It exposes Typert Remote methods `list`, `put`, and `delete` with `ifVersion` optimistic concurrency over both live sessions (`ctx.sessions`) and cold persisted logs (`ctx.sessionPersistence`), without instantiating an agent or live session for cold reads or writes. `maxNoteBytes` is required in `Config`, and live-session writes verify durability after flushing.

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

Mount `MessageFeedbackService` alongside `@game-agent/session-persistence` and `@game-agent/session` (`ctx.sessions`), supplying a positive integer `maxNoteBytes` policy in config.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/message-feedback` when UIs or RPC controllers manage per-assistant-message ratings (`'positive' | 'negative'`), optional notes, and version-checked updates or deletions on live or cold sessions. Choose [`@game-agent/command-feedback`](../command-feedback/README.md) when you only need `/feedback <text>` or whole-session remarks.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; `inject = ['sessionPersistence', 'sessions']`, and `maxNoteBytes` is required with no default in [`src/index.ts`](src/index.ts):

```yaml
- id: message-feedback
  name: '@game-agent/message-feedback'
  config:
    maxNoteBytes: 4096
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `maxNoteBytes` | `number` | required | Positive safe integer (`>= 1`); maximum UTF-8 byte length accepted for `note` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `MessageFeedbackService` (`TypertRemoteService`) serializes per-session operations through `operationTails` and drains pending tasks during fiber disposal (`mutationAdmissionOpen = false`). `currentItems` validates persisted `feedback/message-put` and `feedback/message-delete` payloads with Zod schemas and retains only items whose `sessionId` matches the requested session (excluding parent feedback inherited in forks). `put` verifies that `messageId` comes from an append-origin `assistant/message` (`isAppendSurfaceEvent`), checks `ifVersion`, rejects blank or over-limit notes (`note-blank`, `note-too-large`), and skips writing a new event on matching no-ops. Live writes flush via `ctx.sessions.flush(live)` and re-read `ctx.sessionPersistence` to confirm durability; cold writes append and flush directly through `sessionPersistence.open(sessionId, 'write')` and emit `'feedback/committed'` (`mode: parallel`).

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `MessageFeedbackService` (`ctx.messageFeedback`), `Config`, `@Remote` handlers, and `feedback/committed` event |
| [`src/types.ts`](src/types.ts) | Pure `./types` vocabulary, `SessionEventMap` feedback events, and request/result discriminated unions |
| [`locale/en.json`](locale/en.json) | English service metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese service metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/command-feedback`](../command-feedback/README.md) — provides `FEEDBACK_CATEGORIES` and session-level `feedback/record` events.
- [`@game-agent/session-persistence`](../../session/session-persistence/README.md) — durable storage seam backing cold reads/writes and live durability checks.
- [`@game-agent/session`](../../core/session/README.md) — defines `SessionEventMap` and `isAppendSurfaceEvent`.
- [`@game-agent/session-telemetry-otel`](../../session/session-telemetry-otel/README.md) — consumes `feedback/committed` and `feedback/record` to authorize log export.

-----

<a id="model-experience"></a>
## Model Experience

None, as `feedback/message-put` and `feedback/message-delete` are log-only session events without `surfaceOp` and never enter derived model history or requests.

#### KV Cache effect

Live and cold message-feedback mutations leave `session.surface`, system prompts, and request headers completely untouched, so model KV Cache state is unaffected.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- `Config.maxNoteBytes` has no default value; failing to supply a positive safe integer rejects plugin construction with a `TypeError`.
- `put` only accepts `messageId` values from append-origin `assistant/message` events (`isAppendSurfaceEvent`), returning `target-not-found` for user messages, tool results, or replacement events.
- Live-session writes require an active persistence listener that flushes the appended event to `ctx.sessionPersistence`, throwing if none participates; `feedback/committed` is emitted only on cold writes.
- `currentItems` scopes feedback strictly by `event.data.sessionId === sessionId`, so feedback recorded on a parent session before a fork does not carry over as the fork's own items.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
