---
description: "Configurable Anthropic Messages, OpenAI Chat Completions, and OpenAI Responses providers for sessions."
kind: "package-reference"
---

# @game-agent/llm-compatible-providers

English | [中文](README.zh.md)

## Summary

This plugin registers custom LLM routes for Anthropic Messages, OpenAI Chat Completions, and OpenAI Responses. Configure the endpoint and model IDs in Web Settings or the host profile. Keys resolve through the credential store at request time, and a route without a key reference can use an anonymous endpoint.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

In the Web profile, open **Settings → Models → Add model provider**. Choose a protocol and enter the endpoint root and model IDs. For example, OpenAI-compatible routes often use `https://gateway.example/v1`. The Messages route accepts either the origin or an endpoint ending in `/v1`.

```yaml
- id: llm-compatible-providers
  name: '@game-agent/llm-compatible-providers'
  config:
    providers:
      relay:
        api: openai-responses
        baseURL: https://gateway.example/v1
        apiKeyEnv: GAME_AGENT_PROVIDER_RELAY_API_KEY
        models:
          - id: model-id
```

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals</summary>

The [plugin](src/index.ts) publishes live and configurable routes through `ctx.llm`. It binds a saved credential to the selected endpoint and protocol when discovering models. Messages uses the existing transport. [OpenAI requests](src/openai-request.ts) project session history to the respective wire layouts, and [the stream translator](src/openai-stream.ts) preserves tool-call correlation and token usage.

</details>

<a id="further-exploration"></a>
## Further Exploration

- [Models settings](../../client/ui-settings-models/README.md) — provider creation, credential editing, and model discovery.
- [LLM runtime](../llm/README.md) — shared streaming, model catalog, and tool dispatch contract.
- [Messages transport](../llm-messages/README.md) — shared Anthropic Messages and event-stream parsing.

<a id="model-experience"></a>
## Model Experience

Indirectly, through the model route selected for each session and how that route represents messages and function calls.

#### KV Cache effect

Requests preserve conversation order and report cached input separately when the provider supplies it. Responses requests send local history explicitly and can replay encrypted reasoning to the same endpoint and model.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Each endpoint determines its supported model IDs and features.

- Model discovery uses the endpoint's `GET /models` operation. The form also accepts a manually maintained model list.
- The Chat adapter uses `max_completion_tokens` and streamed usage. Responses uses `max_output_tokens` and `store: false`.
- OpenAI image inputs use inline data for models that declare image support. Tool results carry text.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers</summary>

None.

</details>
