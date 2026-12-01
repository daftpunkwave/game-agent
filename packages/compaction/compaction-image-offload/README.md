---
description: "Durable image offload plugin for compaction and agent retries: marks oldest retained input images as offloaded on IMAGE_OFFLOAD_REQUIRED so subsequent requests emit placeholder text."
kind: "package-reference"
---

# @game-agent/compaction-image-offload

English | [中文](README.zh.md)

## Summary

`@game-agent/compaction-image-offload` recovers requests that fail with `IMAGE_OFFLOAD_REQUIRED` by recording durable `image/offload` events against the oldest retained input images in `user/message` and `tool/result` nodes. When triggered during either an agent model call (`agent/request-error`) or compaction summarization (`compaction/summary-error`), it marks `failure.offloadImages` image occurrences as `offloaded: true` via `imageOffloadProjection` and requests a retry without spending provider retry budget. A separate browser-safe `./projection` export shares replay validation across host and client views. Offload markings are permanent for the session and skip assistant outputs.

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

Mount `compaction-image-offload` alongside `@game-agent/agent`, `@game-agent/sessions` (`@game-agent/session`), and `@game-agent/compaction` when model routes accept images and may reject requests with `IMAGE_OFFLOAD_REQUIRED`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/compaction-image-offload` whenever an image-capable model route enforces per-request image counts or image token limits (`failure.offloadImages`). Browser or detached replay consumers that project `image/offload` session events without loading kernel host plugins should import `@game-agent/compaction-image-offload/projection`.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount the plugin in `game-agent.patch.yml`; [`src/index.ts`](src/index.ts) exposes no configuration fields (`apply(ctx)` mounts listeners directly):

```yaml
- id: image-offload
  name: '@game-agent/compaction-image-offload'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `apply(ctx)` registers `imageOffloadProjection` on `ctx.sessions.registerMessageProjection` and attaches two waterfall handlers: `agent/request-error` (operating across `agent.session.surface.nodes`) and `compaction/summary-error` (operating across `sourceEventSeqs` of the failing summarization request). Both paths call `offloadOldestImages`, which scans only `user/message` and `tool/result` events in request order, selects up to `count` non-offloaded `image` content blocks by depth-first index within each message, and appends a single `image/offload` event. `src/projection.ts` validates strictly increasing `imageIndexes`, rejects duplicate or off-surface targets, and delegates to immutable `offloadMessageImages` in `src/project-message.ts` without importing any Node built-ins.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `apply`) registering projection and error recovery listeners |
| [`src/image-offload.ts`](src/image-offload.ts) | `offloadOldestImages` scanning request nodes and appending `image/offload` |
| [`src/projection.ts`](src/projection.ts) | Browser-safe `./projection` entry defining `ImageOffloadTarget`, `image/offload`, and `imageOffloadProjection` |
| [`src/project-message.ts`](src/project-message.ts) | Immutable `offloadMessageImages` projection setting `offloaded: true` on selected blocks |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/compaction`](../compaction/README.md) — defines the `compaction/summary-error` waterfall recovered by this plugin.
- [`@game-agent/compaction-basic`](../compaction-basic/README.md) — invokes `compaction/summary-error` when summarization hits image limits.
- [`@game-agent/session`](../../core/session/README.md) — host for `registerMessageProjection` and message-projection replay.
- [`@game-agent/llm`](../../llm/llm/README.md) — defines `IMAGE_OFFLOAD_REQUIRED_CODE` and offloaded image placeholder rendering.

-----

<a id="model-experience"></a>
## Model Experience

<a id="model-experience-image-offload"></a>
### `@game-agent/compaction-image-offload`

#### What the model sees

For each offloaded occurrence selected by `image/offload`, `imageOffloadProjection` sets `offloaded: true` on the immutable `image` block inside `user/message` or `tool/result`, causing every route to send placeholder text instead of image payloads on subsequent requests while preserving message text and `assistant/message` blocks.

#### Token effect

Omitting the oldest `failure.offloadImages` images removes their visual token load from retried and future prompts, leaving only short placeholder text tokens without appending replacement surface nodes.

#### KV Cache effect

Marking older `user/message` or `tool/result` images as `offloaded: true` modifies those early message blocks in place on `session.surface`, invalidating the provider's KV Cache from the earliest modified message onward on that retry before re-stabilizing on subsequent turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/image-offload.ts`](src/image-offload.ts) and [`src/projection.ts`](src/projection.ts):

- `offloadOldestImages` inspects only `user/message` and `tool/result` surface nodes; `assistant/message` or system nodes are skipped and cannot be offloaded by this plugin.
- Recovery delegates unchanged through `next()` when an `IMAGE_OFFLOAD_REQUIRED` failure omits `failure.offloadImages`, the signal is already aborted, or zero non-offloaded input images remain.
- `image/offload` decisions are durable append-only mutations in the session log; offloaded images remain placeholders across later turns and model switches.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
