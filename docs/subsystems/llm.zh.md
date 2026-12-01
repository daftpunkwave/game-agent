# 模型接入子系统

[English](llm.md) | 中文

模型接入、凭证管理与守卫（guard）包负责让 **game-agent** 对接各类模型服务商，并将第三方 SDK 类型严格限制在适配器边界以内。

## 模型适配器与流式运行时

| 包名 | 职责 | 核心导出 / 服务 |
|---|---|---|
| [`@game-agent/llm`](../../packages/llm/llm/README.zh.md) | 与厂商无关的流式 LLM 服务及适配器注册表 | `ctx.llm`（`LlmRuntime`）、`llm/stream`、`llm/adapters-updated`、`llm/models-updated` |
| [`@game-agent/llm-api-extensions`](../../packages/llm/llm-api-extensions/README.zh.md) | 为厂商适配器扩展附加顶层请求字段的注册表 | `ctx.llmApiExtensions`（`LlmApiExtensionRegistry`） |
| [`@game-agent/llm-messages`](../../packages/llm/llm-messages/README.zh.md) | Anthropic Messages API 请求转换、流式解析、图片上传与模型目录 | `catalogModelFields`、`messagesConfigFields`、`Config` |
| [`@game-agent/llm-messages-api-key`](../../packages/llm/llm-messages-api-key/README.zh.md) | Messages API 路由的 API Key 认证与凭证门控模型发现 | `apply` 及凭证门控路由 |
| [`@game-agent/messages-auth`](../../packages/llm/messages-auth/README.zh.md) | 按部署环境绑定认证请求头 | `ctx.messagesAuth`（`MessagesAuth`）、`MessagesAuthError` |
| [`@game-agent/model-openai-compatible`](../../packages/llm/model-openai-compatible/README.zh.md) | 面向 [`@game-agent/decision`](../../packages/core/decision/README.zh.md) 的 OpenAI 兼容 `ModelAdapter` 实现 | `OpenAiCompatibleModelAdapter`、`OpenAiCompatibleConfig` |
| [`@game-agent/llm-retry`](../../packages/llm/llm-retry/README.zh.md) | 挂载于 agent loop 恢复扩展点上的按提供方重试策略 | `RetryInternals`、`Config` |
| [`@game-agent/token-meter`](../../packages/llm/token-meter/README.zh.md) | 感知回放的请求与界面 token 用量计量服务 | `ctx.tokenMeter`（`TokenMeter`） |

## 凭证、授权与守卫策略

| 包分组 | 包含的包 | 职责 |
|---|---|---|
| [`credentials`](../../packages/credentials/README.zh.md) | `credentials`、`credentials-local`、`authorization` | 密钥存储 seam（`ctx.credentials`）、本地文件/凭证持久化与宿主授权策略（`ctx.authorization`） |
| [`guard`](../../packages/guard/README.zh.md) | `repeat-tool-reminder`、`timeout-policy` | 循环守卫插件：针对重复调用失败发出提醒，并对声明了 `timeoutMs` 的工具强制协作式超时截止 |
