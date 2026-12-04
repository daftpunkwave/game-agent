---
description: "llm 包分组：与厂商无关的 LLM 流式接口、Messages 与 OpenAI 兼容适配器、鉴权绑定、重试策略与 token 计量。"
kind: "package-group"
---

# `llm/` — 模型适配器、流式传输与用量计量

[English](README.md) | 中文

## 概述

`llm` 分组封装了 **game-agent** 的全部大语言模型提供方接入逻辑，并将厂商协议细节严格隔离在统一接口之后。[`@game-agent/llm`](llm/README.zh.md) 提供中立的 `LlmRuntime` 流式服务与标准消息块；[`@game-agent/llm-messages`](llm-messages/README.zh.md) 与 [`@game-agent/model-openai-compatible`](model-openai-compatible/README.zh.md) 分别适配 Anthropic Messages 与 OpenAI 兼容协议；其余插件提供请求扩展、API Key 鉴权、按提供方重试与回放感知的用量计量。

## 目录

- [包列表](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包列表

`packages/llm/` 下包含九个直属工作区包：

| 包目录 | 服务键 / 类型 | 职责 |
|---|---|---|
| [`llm/`](llm/README.zh.md) | `ctx.llm`（`package-reference`） | 厂商无关的 `LlmRuntime`、适配器注册表、`llm/stream` 瀑布流与标准消息结构 |
| [`llm-api-extensions/`](llm-api-extensions/README.zh.md) | `ctx.llmApiExtensions`（`package-reference`） | 允许插件向提供方请求体安全注入顶层扩展字段的注册表 |
| [`llm-compatible-providers/`](llm-compatible-providers/README.zh.md) | 插件（`package-reference`） | 可配置的 Anthropic Messages、OpenAI Chat Completions 和 OpenAI Responses 路由 |
| [`llm-messages/`](llm-messages/README.zh.md) | 工具库（`package-library`） | Anthropic Messages 适配器、SSE 解析、Files API 图片上传与 `/models` 缓存 |
| [`llm-messages-api-key/`](llm-messages-api-key/README.zh.md) | 插件（`package-reference`） | Messages API 路由的 API Key 认证与凭证门控模型发现 |
| [`llm-retry/`](llm-retry/README.zh.md) | 插件（`package-reference`） | 挂载在 agent loop 恢复扩展点上的按提供方持久化重试策略 |
| [`messages-auth/`](messages-auth/README.zh.md) | `ctx.messagesAuth`（`package-reference`） | 将 API Key 与计费凭证绑定到对应模型部署请求头 |
| [`model-openai-compatible/`](model-openai-compatible/README.zh.md) | 工具库（`package-library`） | 面向 `@game-agent/decision` 的 OpenAI 兼容 Chat Completions `ModelAdapter` |
| [`token-meter/`](token-meter/README.zh.md) | `ctx.tokenMeter`（`package-reference`） | 感知回放的 token 用量、上下文压力与表面占比计量服务 |

<a id="related-documentation"></a>
## 相关文档

- [`packages/`](../README.zh.md) — 工作区包索引与分层规则。
- [`credentials/`](../credentials/README.zh.md) — 为 `messages-auth` 提供密钥存储与授权后端。
- [模型接入子系统](../../docs/subsystems/llm.zh.md) — 流式架构与厂商边界约定。

<a id="dev-note"></a>
## 开发备注

无。
