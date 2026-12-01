---
description: "Semantic durability checkpoints flushing session persistence before model requests, top-level tool side effects, and finished steps."
kind: "package-reference"
---

# @game-agent/session-checkpoint-policy

English | [中文](README.zh.md)

## Summary

`@game-agent/session-checkpoint-policy` coordinates durability flushes on [`ctx.sessionPersistence`](../session-persistence/README.md) at semantically meaningful boundaries (`inject = ['llm', 'sessionPersistence', 'sessions', 'tools']`). Instead of blindly fsyncing every memory append, it flushes persisted session logs immediately before external model requests, top-level side-effecting tool execution, and completed agent steps, preserving crash recovery cleanly with minimal I/O overhead.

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

### When to choose it

Mount `@game-agent/session-checkpoint-policy` alongside `@game-agent/session-persistence-jsonl` or `@game-agent/session-persistence-sqlite` in production profiles (`@game-agent/base`) so unexpected process crashes never leave unrecorded model prompts or executed side-effect boundaries behind.

### Minimal configuration

`@game-agent/session-checkpoint-policy` exports `name`, `inject`, and `apply` in [`src/index.ts`](src/index.ts) with no configurable schema fields (`config: {}`):

```yaml
- id: session-checkpoint-policy
  name: '@game-agent/session-checkpoint-policy'
  config: {}
```

See [`src/index.ts`](src/index.ts) and its crash-recovery test (`tests/crash-recovery.e2e.ts`) for checkpoint boundary ordering.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Live persistence backends buffer writes briefly in memory (`LiveWriteBuffer`) for high throughput. Rather than turning every small event append into a synchronous disk flush, `apply` hooks `ctx.llm`, `ctx.tools`, and `ctx.sessions` lifecycle waterfalls via `ctx.effect` and flushes `ctx.sessionPersistence` strictly before irreversible external requests or at completed step checkpoints.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'session-checkpoint-policy'`) attaching flush checkpoints to `llm`, `tools`, and `sessions` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-persistence`](../session-persistence/README.md) — durable `ctx.sessionPersistence` seam flushed at checkpoints.
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.md) — concrete backend pairing buffered live writes with checkpoint flushes.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-checkpoint-policy` only flushes persisted session logs to disk at runtime boundaries without altering prompts, messages, or tools.

#### KV Cache effect

This plugin inserts no prompt text or messages and performs zero KV Cache-invalidating mutations.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Durability guarantees rely on mounted persistence and downstream tool discipline:

- Requires all four peer services (`llm`, `sessionPersistence`, `sessions`, `tools`) in the active composition.
- Events buffered inside a backend between semantic checkpoints remain in memory until the next request, tool dispatch, or step completion flush.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
