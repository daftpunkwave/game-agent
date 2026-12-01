---
description: "Log-only session feedback plugin registering /feedback, ctx.sessionFeedback.record Remote, FEEDBACK_CATEGORIES, and the feedback/record session event."
kind: "package-reference"
---

# @game-agent/command-feedback

English | [中文](README.zh.md)

## Summary

`@game-agent/command-feedback` records session-level human remarks as log-only `feedback/record` events without starting model turns or entering `session.surface`. Mounting the plugin registers `/feedback <text>` on `ctx.commands` and mounts `SessionFeedbackService` (`ctx.sessionFeedback`) with the `sessionFeedback.record` Remote for live sessions. Programmatic callers can also call `recordFeedback(session, entry)` with `FEEDBACK_CATEGORIES` values. Appends are eager and unflushed, and the Remote accepts live sessions only.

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

Mount `command-feedback` alongside `@game-agent/commands` and `@game-agent/session` (`ctx.sessions`) to expose `/feedback` in command adapters and `sessionFeedback.record` over Typert RPC, or import `@game-agent/command-feedback/types` in browser clients for shared category and payload types.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/command-feedback` for whole-session remarks, slash-command feedback, and the canonical `FEEDBACK_CATEGORIES` taxonomy. Choose [`@game-agent/message-feedback`](../message-feedback/README.md) instead when users rate, annotate, or delete feedback on individual assistant messages across cold persisted sessions.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; [`src/index.ts`](src/index.ts) declares `inject = ['commands']` (plus `inject = ['sessions']` on `SessionFeedbackService`) and takes no `Config`:

```yaml
- id: command-feedback
  name: '@game-agent/command-feedback'
```

Direct helper and category surface:

- `FEEDBACK_CATEGORIES`: `['task-result', 'instruction-following', 'product-interaction', 'service-stability', 'resource-cost', 'security-privacy-permission', 'other']`.
- `recordFeedback(session, entry)`: trims `entry.text`, omits blank text, and appends `'feedback/record'` even when both `text` and `category` are omitted.
- `ctx.sessionFeedback.record({ sessionId, text?, category? })`: returns `{ ok: true, value: { recorded: true } }` or `{ ok: false, error: { code: 'session-not-found', sessionId } }`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

`src/types.ts` stays free of kernel and host values so browser and RPC clients can import `FeedbackCategory`, `FeedbackRecord`, and `SessionFeedbackRecord*` via `./types`, while augmenting `SessionEventMap` with `'feedback/record'`. In `src/index.ts`, `apply(ctx)` mounts `SessionFeedbackService` (`TypertRemoteService`, `@Remote('record')`) on `ctx.sessionFeedback` and registers the `feedback` command (`recordInput: false`). When `/feedback <text>` runs, empty trimmed input returns a usage error without logging an event; non-empty input appends `feedback/record` and reports `session.id` plus `getOrCreateAnonymousUserId()`.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `FEEDBACK_CATEGORIES`, `recordFeedback`, `SessionFeedbackService` (`ctx.sessionFeedback`), and `/feedback` plugin |
| [`src/types.ts`](src/types.ts) | Pure `./types` vocabulary, `SessionEventMap['feedback/record']`, and `sessionFeedback.record` types |
| [`locale/en.json`](locale/en.json) | English category/command labels |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese category/command labels |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/message-feedback`](../message-feedback/README.md) — per-message ratings, notes, versioned edits, and cold persistence writes.
- [`@game-agent/commands`](../../interaction/commands/README.md) — command registration and `CommandInvocation` lifecycle.
- [`@game-agent/anonymous-user-id`](../../identity/anonymous-user-id/README.md) — installation identifier included in `/feedback` confirmations.
- [`@game-agent/session`](../../core/session/README.md) — event-sourced log where `feedback/record` events are appended.

-----

<a id="model-experience"></a>
## Model Experience

None, as `feedback/record` events carry no `surfaceOp`, never enter derived model context or history, and `/feedback` invokes no model turn.

#### KV Cache effect

This package appends only log-only metadata events without changing `session.surface`, system prompts, or request headers, leaving KV Cache prefixes unchanged.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- `SessionFeedbackService.record` looks up sessions only in `ctx.sessions.get(sessionId)`, returning `session-not-found` for unmounted persisted sessions.
- `recordFeedback` and `sessionFeedback.record` append without flushing `ctx.sessions.flush`, so acknowledgement indicates log append rather than disk durability.
- `/feedback` rejects empty input (`Usage: /feedback <text>`) and does not parse a category flag from command arguments; categories require calling `recordFeedback` or `sessionFeedback.record`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
