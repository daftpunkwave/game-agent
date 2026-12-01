---
description: "Provider-neutral streaming LLM runtime (ctx.llm), canonical message/content blocks, chunk assembler, and retry/replay waterfall."
kind: "package-reference"
---

# @game-agent/llm

English | [中文](README.zh.md)

## Summary

`@game-agent/llm` defines `LlmRuntime` (`ctx.llm`), the provider-neutral interface through which agent loops register model adapters, resolve route capabilities, prepare call configs, and stream responses. It exports canonical immutable messages (`createUserMessage`, `createAssistantMessage`), `BlockAssembler` for incremental stream assembly, compact `AssistantStreamRecord` storage, `llm/stream` waterfall hooks, and Typert model discovery remotes.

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

Mount `@game-agent/llm` whenever kernel agent plugins call LLMs (`@game-agent/agent-loop`, `@game-agent/compaction-basic`), intercept model requests via `llm/stream` (`@game-agent/llm-replay`), or register provider adapters (`registerAdapter`). For stateless single-shot behavior-tree decisions, use `@game-agent/decision` instead.

### Minimal configuration

`@game-agent/llm` exports `LlmRuntime` as default with no required configuration fields (`config: {}`):

```ts
import LlmRuntime from '@game-agent/llm'

ctx.plugin(LlmRuntime)
const providers = ctx.llm.listProviders()
```

Subpaths include `./types`, `./message`, `./assistant-stream`, `./typert`, and `./remote`. See [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts) for the full streaming and message contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`LlmRuntime` isolates provider wire formats from callers: adapters implement `prepareCall` and `stream(options)` returning `StreamChunk` iterables, while callers dispatch through the `llm/stream` waterfall event so retry, compaction, and replay plugins can intercept calls cleanly. Immutable message builders (`message.ts`) enforce attribution (`MessageSourceMap`), `callConfigEquals` detects meaningful header changes for cache tracking, and `AssistantStreamAccumulator` stores compact replayable chunk logs.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LlmRuntime` (`ctx.llm`), `LlmError`, adapter registry, `prepareCall`, and discovery methods |
| [`src/types.ts`](src/types.ts) | Canonical `ContentBlock`, `RequestMessage`, `ToolSchema`, `StreamChunk`, `llm/adapters-updated`, `llm/models-updated` |
| [`src/message.ts`](src/message.ts) | Immutable message constructors (`freezeMessage`), `MessageSourceMap`, `extractTextContent` |
| [`src/assembler.ts`](src/assembler.ts) | `BlockAssembler` assembling incremental chunks into assistant messages |
| [`src/assistant-stream.ts`](src/assistant-stream.ts) | Compact `AssistantStreamRecord` representation and expansion helpers (`./assistant-stream`) |
| [`src/content.ts`](src/content.ts) | Image/file projection (`projectImagesForTextModel`, `projectFilesToText`, `projectToolUpdates`) |
| [`src/call-config.ts`](src/call-config.ts) | `LlmCallConfig`, `callConfigEquals`, and agent-loop request markers |
| [`src/retry-policy.ts`](src/retry-policy.ts) | `RetryPolicySchema` and `resolveRetryPolicy` normal/always backoff resolution |
| [`src/attribution.ts`](src/attribution.ts) | `APP_IDENTITY` and `User-Agent` `attributionHeaders` (`GAME_AGENT_USER_AGENT_SUFFIX`) |
| [`src/error.ts`](src/error.ts) | `LLM_FAILURE_CODES` (`CONTEXT_WINDOW_EXCEEDED_CODE`, `IMAGE_OFFLOAD_REQUIRED_CODE`, `QUOTA_EXCEEDED_CODE`, etc.) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM adapters and metering.
- [`@game-agent/llm-messages`](../llm-messages/README.md) — concrete Messages API provider mounted into `ctx.llm`.
- [`@game-agent/agent-loop`](../../core/agent-loop/README.md) — primary consumer driving streaming turns over `ctx.llm`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through concrete provider adapters and `llm/stream` interceptors registered on `ctx.llm`; `@game-agent/llm` defines canonical message structures and header equivalence without introducing prompt text of its own.

#### KV Cache effect

`callConfigEquals` and stable `Message` attribution preserve header stability so downstream prompt assemblers and adapters avoid unintentional prefix cache invalidation.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Runtime capability depends on mounted adapters and extension compliance:

- Requires at least one registered provider adapter (`registerAdapter`) before `prepareCall` or streaming calls succeed.
- `GAME_AGENT_USER_AGENT_SUFFIX` in `attribution.ts` must conform to an RFC 9110 product token or initialization throws.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
