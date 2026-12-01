# LLM Subsystem

English | [中文](llm.zh.md)

The LLM, credentials, and guard packages connect **game-agent** to model providers while keeping vendor SDK types confined behind provider adapters.

## Model adapters and streaming runtime

| Package | Role | Key Exports / Services |
|---|---|---|
| [`@game-agent/llm`](../../packages/llm/llm/README.md) | Provider-neutral streaming service and adapter registry | `ctx.llm` (`LlmRuntime`), `llm/stream`, `llm/adapters-updated`, `llm/models-updated` |
| [`@game-agent/llm-api-extensions`](../../packages/llm/llm-api-extensions/README.md) | Additive top-level request-field registry for provider adapters | `ctx.llmApiExtensions` (`LlmApiExtensionRegistry`) |
| [`@game-agent/llm-messages`](../../packages/llm/llm-messages/README.md) | Anthropic Messages API transport, streaming, image upload, and model catalog | `catalogModelFields`, `messagesConfigFields`, `Config` |
| [`@game-agent/llm-messages-api-key`](../../packages/llm/llm-messages-api-key/README.md) | API-key authentication and credential-gated model discovery for Messages | `apply`, credential-gated route helpers |
| [`@game-agent/messages-auth`](../../packages/llm/messages-auth/README.md) | Request authentication header binding per deployment | `ctx.messagesAuth` (`MessagesAuth`), `MessagesAuthError` |
| [`@game-agent/model-openai-compatible`](../../packages/llm/model-openai-compatible/README.md) | OpenAI-compatible `ModelAdapter` implementation for [`@game-agent/decision`](../../packages/core/decision/README.md) | `OpenAiCompatibleModelAdapter`, `OpenAiCompatibleConfig` |
| [`@game-agent/llm-retry`](../../packages/llm/llm-retry/README.md) | Durable provider-routed retry policy on the agent-loop recovery hook | `RetryInternals`, `Config` |
| [`@game-agent/token-meter`](../../packages/llm/token-meter/README.md) | Replay-aware request and surface token accounting | `ctx.tokenMeter` (`TokenMeter`) |

## Credentials, authorization, and guards

| Group | Packages | Responsibility |
|---|---|---|
| [`credentials`](../../packages/credentials/README.md) | `credentials`, `credentials-local`, `authorization` | Secret storage seam (`ctx.credentials`), local keychain/file persistence, and host authorization policies (`ctx.authorization`) |
| [`guard`](../../packages/guard/README.md) | `repeat-tool-reminder`, `timeout-policy` | Loop guards that warn on repeated failing tool calls and enforce cooperative `timeoutMs` ceilings on tool execution |
