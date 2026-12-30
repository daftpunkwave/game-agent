---
description: "Event-sourced session store plugin (@game-agent/session): append-only session event log, derived SessionSurface LLM message history, fork seeding, and repair utilities."
kind: "package-reference"
---

# @game-agent/session

English | [中文](README.zh.md)

## Summary

`@game-agent/session` provides `ctx.sessions` (`SessionStore`), the in-memory event-sourced session log and derived LLM message-history engine. By default, each session keeps an append-only sequence of `SessionEvent` records paired with a folded `SessionSurface` view (`deriveMessages()`) and `request/header` / `tool-history` reconstruction. Persistence plugins subscribe to `session/event` and `session/flush` rather than living inside this package. Choose `@game-agent/session` for every kernel-loop deployment or tool/projection plugin that reads or appends session events. Subpath exports `./surface` and `./types` keep browser clients decoupled from Node internals.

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

Mount `@game-agent/session` once per deployment (with no configuration fields) so `ctx.sessions` is available to `AgentLoop`, `SystemPrompt`, projections, and persistence plugins.

### When to choose it

Choose `@game-agent/session` whenever storing, replaying, forking, repairing, or projecting conversation events into LLM messages. Import `@game-agent/session/surface` or `@game-agent/session/types` in browser/client code to avoid Node-only `node:path` validation imports.

For independent proposals, [`ProposalHost.open()`](../agent-loop/README.md#use-this-package) can enable a turn window on a fresh live memory session. `Session.retainedTurns` then limits closed turns. The active turn remains available until it closes. Windows reject persistence, forks, reattachment, plugin message projections, surface replacement and references to earlier turns. Use a host without compaction.

After publication of `turn/end`, the session drops expired events and their derived messages and tool definitions. `session.seq` stays absolute. A snapshot may begin above zero, and reads of expired positions return no events. The window retains the fixed system message as a prefix to `deriveMessages()` after its event expires. Consumers holding earlier snapshots still own those references.

### Minimal configuration

Mount `@game-agent/session` in Kernel YAML (it defines no `Config` fields):

```yaml
- id: session
  name: '@game-agent/session'
```

See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for `SessionStore`, `Session`, `SessionEvent`, and `session/*` event contracts. Historical action-card decisions and notice source metadata remain read-only vocabulary so existing logs still open; no producer, action service, or Client projection is registered.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how append-only logs, `SessionSurface` folding, fork seeds, and repair work; usage is covered in [Use this package](#use-this-package).

### Design concept

`SessionStore` (`ctx.sessions`) manages live `Session` instances keyed by `SessionId`. Every `session.append()` validates event payloads, freezes messages (`adoptSessionEvent()`), advances `SessionSurface` (`foldSurface()` supporting both append and compaction/pruning replacement ops), updates `ToolHistoryProjection` and `foldRequestHeader()`, and emits post-commit `session/event` notifications scoped via `@game-agent/scope`. Creation separates `prepare()` / `SessionPreparation` from `enter()` and `announce()` so a synchronous `session/created` veto cleanly rolls back membership. `buildForkSeed()` and `interruptedTurnClosers()` repair unclosed turns and pending tool calls with `TOOL_NOT_STARTED` or `TOOL_OUTCOME_UNKNOWN`, while `encodeSeqRanges()` / `decodeSeqRanges()` compress `sourceEventSeqs` metadata.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionStore` (`ctx.sessions`), `Session`, `adoptSessionEvent()`, and `session/*` events |
| [`src/surface.ts`](src/surface.ts) | Browser-safe `SessionSurface`, `SurfaceManager`, `foldSurface()`, and `deriveEventMessage()` |
| [`src/types.ts`](src/types.ts) | `SessionId`, `SessionSeq`, `SessionHeader`, `SessionEventMap`, and `PluginRecord` |
| [`src/fork.ts`](src/fork.ts) | `buildForkSeed()` constructing repaired prefix seeds for forked sessions |
| [`src/fork-error.ts`](src/fork-error.ts) | `SessionForkError` (`SESSION_NOT_FOUND`, etc.) |
| [`src/repair.ts`](src/repair.ts) | `interruptedTurnClosers()`, `openTurnClosers()`, and `ToolCallRecovery` |
| [`src/request-header.ts`](src/request-header.ts) | `canonicalHeader()`, `headerEquals()`, and `foldRequestHeader()` |
| [`src/tool-history.ts`](src/tool-history.ts) | `ToolHistoryProjection` reconstructing historical tool definitions |
| [`src/validation.ts`](src/validation.ts) | `validateSessionLog()`, `checkSessionLog()`, and `buildSessionHeader()` |
| [`src/preparation.ts`](src/preparation.ts) | `SessionPreparation` managing unpublished sessions before announcement |
| [`src/seq-ranges.ts`](src/seq-ranges.ts) | `encodeSeqRanges()` and `decodeSeqRanges()` lossless range encoding |
| [`src/known-event-types.ts`](src/known-event-types.ts) | Generated `KNOWN_SESSION_EVENT_TYPES` and `MESSAGE_PROJECTION_EVENT_TYPES` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [Session Subsystem](../../../docs/subsystems/session.md) — end-to-end session storage, persistence, and projection architecture.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — primary consumer appending turn, request, and message events to `Session`.
- [`@game-agent/session-persistence`](../../session/session-persistence/README.md) — durable disk persistence listening to `session/event` and `session/flush`.

-----

<a id="model-experience"></a>
## Model Experience

### `Session.deriveMessages()` and `SessionSurface`

#### What the model sees

`deriveMessages()` projects the active `SessionSurface` into ordered LLM messages (`system`, `developer`, `user`, `assistant`, and `tool`), skipping compacted or replaced source events while preserving `ToolHistory` and canonical `request/header` alignment.

#### Token effect

Append-only turns accumulate tokens linearly until compaction or pruning plugins append replacement surface events (`SurfaceOp`) that replace historical message ranges with compact summaries or pruned stubs.

#### KV Cache effect

Appending events preserves earlier `SessionSurface` nodes identically for KV Cache prefix reuse; only surface replacement operations (`compaction`, section retirement/supersession) invalidate prior prefix ranges.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the separation of in-memory log mechanics from disk persistence:

- **No built-in durable persistence**: `SessionStore` stores sessions strictly in memory; saving and restoring logs across restarts requires a persistence plugin subscribing to `session/event` and `session/flush` (such as `@game-agent/session-persistence`).
- **Synchronous `session/created` veto only**: `session/created` listeners can synchronously throw to roll back store entry, whereas returned rejected promises are logged and cannot retroactively veto creation.
- **Node `node:path` in root validation**: [`src/validation.ts`](src/validation.ts) imports `node:path`, so browser callers must import `@game-agent/session/surface` or `@game-agent/session/types` instead of the root entry.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
