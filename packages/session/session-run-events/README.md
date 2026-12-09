---
description: "Pure projection of durable Session events into bounded run events, shared by the headless --json stream and remote clients."
kind: "package-library"
---

# @game-agent/session-run-events

English | [中文](README.zh.md)

## Summary

`@game-agent/session-run-events` turns durable Session events into run events, the newline-delimited vocabulary of `game-agent --profile headless --json`: `status` boundaries, committed `thinking` and `text`, `tool_call`, `tool_result`, and the approval audit pair. `createRunEventProjector` reads each event structurally, so an in-memory event and a wire event from `session/follow` project the same way, and `boundJsonLine` serializes one run event under the per-string and per-line byte caps. See the [run-event JSON reference](../../../docs/subsystems/run-events.md) for every field and attach-only event.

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

### When to use it

Use `@game-agent/session-run-events` wherever a writer emits run events, so every writer speaks one vocabulary: the headless `--json` stream projects its own Agent's events with it, and a remote client projects the events it follows. It is a pure library with no runtime dependencies, no kernel plugin, no kernel augmentation, and no Node.js-only API, so Host code, Node-hosted Client code, and browser code can import it.

### Entry point

Create one projector per Session and feed it that Session's events in log order, from [`src/index.ts`](src/index.ts):

```ts
import { boundJsonLine, createRunEventProjector } from '@game-agent/session-run-events'

const projector = createRunEventProjector()
for (const runEvent of projector.project(event)) stdout.write(`${boundJsonLine(runEvent)}\n`)
```

A field of the wrong shape is skipped instead of throwing, because wire data is not trusted. The opening `session` event and any terminal answer belong to each writer.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Every projected event is a commit point: text and reasoning come only from committed `assistant/message` content, never from a live attempt that may still be retried, so the stream never carries content the durable log does not contain. The projector keeps one piece of state, the usage of the current step: a retried attempt keeps its billed tokens only in its `assistant/attempt` stream, so usage is summed across attempts and omitted when any attempt reported no sample. Byte lengths are computed from the string and truncation uses `TextEncoder` and `TextDecoder`, matching Node.js `Buffer` decoding (a split trailing character is dropped, a leading byte order mark is kept).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting the projector and the line bound |
| [`src/project.ts`](src/project.ts) | `createRunEventProjector`, `RunEvent`, `RunEventSource`, `RunStepUsage`, and step usage accumulation |
| [`src/bound.ts`](src/bound.ts) | `boundJsonLine`, `MAX_STRING_BYTES` (8 KiB), `MAX_EVENT_BYTES` (32 KiB), and the depth cut at 64 levels |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence, projection, and format packages.
- [`@game-agent/headless`](../../bundle/headless/README.md) — the `--json` stream that projects its Agent's events with this package.
- [`@game-agent/api-session-controller`](../../api/session-controller/README.md) — `session/follow`, the wire event source a remote client projects.
- [Run-event JSON reference](../../../docs/subsystems/run-events.md) — event fields and output bounds.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-run-events` reshapes Session events for output streams after they are committed and exposes no model prompts or tools.

#### KV Cache effect

This library reads committed events for output only and has zero effect on model KV Cache behavior.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The projection covers the events a run stream reports today:

- User messages and questions are left to each writer; approval audit events are projected, while an answering client may join them to its forwarded request.
- A projector holds the usage of one Session's current step, so a writer that follows several Sessions needs one projector per Session.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
