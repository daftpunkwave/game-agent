---
description: "The llm package group: provider-neutral LLM streaming, Messages and OpenAI-compatible adapters, auth binding, retries, and token metering."
kind: "package-group"
---

# llm/ — Model Adapters, Streaming, and Metering

English | [中文](README.zh.md)

## Summary

The `llm` group contains all **game-agent** model-provider integrations, confined strictly behind provider-neutral interfaces. [`@game-agent/llm`](llm/README.md) owns `LlmRuntime` streaming and canonical message blocks; [`@game-agent/llm-messages`](llm-messages/README.md) and [`@game-agent/model-openai-compatible`](model-openai-compatible/README.md) adapt Anthropic Messages and OpenAI Chat Completions; and companion plugins handle auth (`messages-auth`), API-key discovery (`llm-messages-api-key`), request extensions (`llm-api-extensions`), retries (`llm-retry`), and replay-aware metering (`token-meter`).

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Nine packages live directly under `packages/llm/`:

| Package | Service Key / Kind | Role |
|---|---|---|
| [`llm/`](llm/README.md) | `ctx.llm` (`package-reference`) | Provider-neutral `LlmRuntime`, adapter registry, `llm/stream` waterfall, canonical messages |
| [`llm-api-extensions/`](llm-api-extensions/README.md) | `ctx.llmApiExtensions` (`package-reference`) | Registry for additive top-level provider request fields |
| [`llm-compatible-providers/`](llm-compatible-providers/README.md) | Plugin (`package-reference`) | Configurable Anthropic Messages, OpenAI Chat Completions, and OpenAI Responses routes |
| [`llm-messages/`](llm-messages/README.md) | Library (`package-library`) | Anthropic Messages adapter, SSE translation, Files API image uploads, `/models` cache |
| [`llm-messages-api-key/`](llm-messages-api-key/README.md) | Plugin (`package-reference`) | API-key authentication and credential-gated model discovery for Messages |
| [`llm-retry/`](llm-retry/README.md) | Plugin (`package-reference`) | Durable provider-routed request retry policy on the agent loop recovery hook |
| [`messages-auth/`](messages-auth/README.md) | `ctx.messagesAuth` (`package-reference`) | Binds API keys and billing credentials to deployed model request headers |
| [`model-openai-compatible/`](model-openai-compatible/README.md) | Library (`package-library`) | OpenAI-compatible Chat Completions `ModelAdapter` for `@game-agent/decision` |
| [`token-meter/`](token-meter/README.md) | `ctx.tokenMeter` (`package-reference`) | Replay-aware token usage, context pressure, and surface breakdown estimator |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`credentials/`](../credentials/README.md) — secret storage backing `messages-auth`.
- [LLM Subsystem](../../docs/subsystems/llm.md) — streaming architecture and provider confinement.

<a id="dev-note"></a>
## Dev Note

None.
