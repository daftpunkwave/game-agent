---
description: "Kernel plugin that short-circuits llm/stream calls in tests using recorded JSONL replay transcripts."
kind: "package-reference"
---

# @game-agent/llm-replay

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-replay` (`name = 'llm-replay'`, `inject = ['llm']`) intercepts `llm/stream` requests inside a kernel container and replays recorded JSONL chunk scripts from `GAME_AGENT_SNAPSHOT_FILE` or `GAME_AGENT_SNAPSHOT_OVERRIDE`. Snapshot suites use it alongside `installLlmReplay`, `loadSessionScripts`, and `deriveReplayScript` for offline deterministic runs.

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

Install `llm-replay` into test containers to replace live model streaming with deterministic recorded chunks.

### When to use it

Choose `@game-agent/llm-replay` for in-process deterministic snapshot replay (`llm/stream` interception); use `@game-agent/llm-mock-server` instead when testing HTTP transport behavior, headers, or connection errors.

### Minimal configuration

Mount the plugin or call `installLlmReplay`; config defaults resolve from `GAME_AGENT_SNAPSHOT_FILE` and `GAME_AGENT_SNAPSHOT_OVERRIDE`, defined in [`src/index.ts`](src/index.ts).

```ts
import * as llmReplay from '@game-agent/llm-replay'

ctx.plugin(llmReplay, {})
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

All replay script loading, session derivation, pacing, and `llm/stream` interception live in [`src/index.ts`](src/index.ts).

### Design concept

The plugin registers an `llm/stream` filter handler that derives or loads JSONL replay chunks via `deriveReplayScript` and `loadSessionScripts`, emitting recorded chunks at intervals controlled by `paceMs`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `llm-replay` plugin definition, `installLlmReplay`, `deriveReplayScript`, `loadSessionScripts`, `paceMs` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Session Snapshot Package](../session-snapshot/README.md) — snapshot suites powered by `llm-replay`.
- [LLM Mock Server Package](../llm-mock-server/README.md) — local HTTP mock alternative.

-----

<a id="model-experience"></a>
## Model Experience

None, as `llm-replay` replays pre-recorded `llm/stream` chunks in test suites without invoking live language models.

#### KV Cache effect

Recorded chunk replay runs locally without remote provider inference and carries no KV cache cost.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Replay scripts break when prompt inputs or tool contracts diverge from the recorded `GAME_AGENT_SNAPSHOT_FILE` fixture.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
