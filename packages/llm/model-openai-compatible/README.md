---
description: "OpenAI-compatible Chat Completions adapter implementing ModelAdapter for bounded single-shot DecisionEngine calls."
kind: "package-library"
---

# @game-agent/model-openai-compatible

English | [中文](README.zh.md)

## Summary

`@game-agent/model-openai-compatible` adapts any OpenAI-compatible `/chat/completions` HTTP endpoint to the [`ModelAdapter`](../../core/decision/README.md) port used by [`DecisionEngine`](../../core/decision/README.md) and `game-agent run`. It translates `ModelRequest` (`system`, `user`, function tools, `maxOutputTokens`) into Chat Completions JSON, maps `tool_calls` (preserving malformed JSON calls in `malformedCalls`), extracts cached token usage, and contains HTTP/network errors behind `GameAgentError`.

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

Use `@game-agent/model-openai-compatible` in headless game runtimes (`apps/cli` `run`, `AgentRuntime` + `DecisionEngine`) when calling OpenAI-compatible inference servers (vLLM, OpenAI, Ollama, local proxies). For multi-turn kernel streaming loops, use `@game-agent/llm-messages` with `@game-agent/llm`.

### Entry point

Instantiate `OpenAiCompatibleModelAdapter` with `OpenAiCompatibleConfig` from [`src/index.ts`](src/index.ts):

```ts
import { DecisionEngine } from '@game-agent/decision'
import { OpenAiCompatibleModelAdapter } from '@game-agent/model-openai-compatible'

const model = new OpenAiCompatibleModelAdapter({
  baseUrl: 'https://api.example.com/v1',
  model: 'gpt-4o',
  apiKey: process.env.MODEL_API_KEY!,
})
const decision = new DecisionEngine({ model, gameRules: '...' })
```

`complete(request, signal)` resolves a `ModelResponse` containing `text`, parsed `toolCalls`, any `malformedCalls` with unparseable arguments, and optional `usage`; non-2xx responses reject with `GameAgentError` carrying a 300-character body snippet (`ERROR_BODY_LIMIT`).

Missing or empty arguments count as malformed. A tool without parameters still sends `{}`. Incomplete, negative or inconsistent token counts leave usage unknown. HTTP error snippets redact exact matches of the configured API key before truncation.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Built around native `fetch` (injectable via `OpenAiCompatibleConfig.fetch` for tests) and `@game-agent/contracts` + `@game-agent/decision`, the adapter never leaks third-party SDK types across the `llm` layer boundary. Tool call arguments failing `JSON.parse` are returned cleanly inside `malformedCalls` instead of throwing or dropping proposals silently.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `OpenAiCompatibleConfig` and `OpenAiCompatibleModelAdapter.complete` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM adapters.
- [`@game-agent/decision`](../../core/decision/README.md) — `DecisionEngine` consuming `ModelAdapter`.
- [LLM Subsystem](../../../docs/subsystems/llm.md) — model adapter boundaries and confinement.

-----

<a id="model-experience"></a>
## Model Experience

### Chat Completions request serialization (`complete`)

#### What the model sees

The endpoint receives one `system` message, one `user` message, sorted OpenAI `type: 'function'` tool definitions derived from `ModelRequest.tools`, and `max_tokens` (`temperature` when configured).

#### Token effect

Transfers the bounded single-shot decision payload and receives assistant `content`, `tool_calls`, and `usage` (`inputTokens`, `outputTokens`, `cachedInputTokens`).

#### KV Cache effect

Because `DecisionEngine` fixes the `system` prefix and sorts tool definitions deterministically, forwarding them verbatim via Chat Completions lets supporting providers cache the prefix automatically.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Design focuses strictly on single-shot synchronous JSON completions for behavior trees:

- Only translates non-streaming `/chat/completions` calls (one `system` + one `user` message); multi-turn Anthropic Messages features live in `@game-agent/llm-messages`.
- HTTP error snippets are truncated to `ERROR_BODY_LIMIT` (`300` characters) inside `GameAgentError` messages.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
