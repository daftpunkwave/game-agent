---
description: "Scriptable HTTP mock LLM server and CLI emitting OpenAI-compatible streaming responses and deterministic transport errors."
kind: "package-library"
---

# @game-agent/llm-mock-server

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-mock-server` implements `MockLlmServer`, `startMockLlmServer`, `parseMockLlmCliArgs`, `MOCK_LLM_BEHAVIORS`, and `CONNECTION_REFUSED_BEHAVIOR` to serve OpenAI-compatible chat/streaming responses or simulated transport failures over local HTTP. Integration tests and smoke scripts launch it programmatically or via its CLI binary to exercise model adapters without external API calls.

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

Choose `@game-agent/llm-mock-server` when testing OpenAI-compatible HTTP adapters, retry logic, timeout handling, or connection-refused errors end-to-end; use `@game-agent/llm-replay` instead when replaying recorded in-process `llm/stream` fixtures.

### Entry point

Start an ephemeral server via `startMockLlmServer` in test setup and close it on teardown; see [`src/index.ts`](src/index.ts) for supported `MOCK_LLM_BEHAVIORS` options.

```ts
import { startMockLlmServer } from '@game-agent/llm-mock-server'

const server = await startMockLlmServer({ behavior: 'ok' })
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The library separates server request handlers from CLI argument parsing and the standalone executable entry point.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Core `MockLlmServer`, `startMockLlmServer`, `MOCK_LLM_BEHAVIORS`, and `CONNECTION_REFUSED_BEHAVIOR` |
| [`src/cli.ts`](src/cli.ts) | `parseMockLlmCliArgs` and CLI runner logic |
| [`src/bin.ts`](src/bin.ts) | Standalone binary entry point |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [LLM Replay Package](../llm-replay/README.md) — in-process `llm/stream` replay alternative.
- [LLM Package Group](../../llm/README.md) — OpenAI-compatible model adapter tested against this server.

-----

<a id="model-experience"></a>
## Model Experience

None, as `MockLlmServer` emulates deterministic server responses in tests rather than running inference or formatting agent prompts.

#### KV Cache effect

Local mock responses do not communicate with real inference servers or consume provider KV caches.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Implements test behaviors defined in `MOCK_LLM_BEHAVIORS` rather than full provider API parity.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
