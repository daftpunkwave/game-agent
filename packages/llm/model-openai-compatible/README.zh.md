---
description: "将 OpenAI 兼容 /chat/completions 接口适配为 DecisionEngine 使用的 ModelAdapter 单次推理端口。"
kind: "package-library"
---

# @game-agent/model-openai-compatible

[English](README.md) | 中文

## 概述

`@game-agent/model-openai-compatible` 将任意 OpenAI 兼容 `/chat/completions` HTTP 端点适配到 [`DecisionEngine`](../../core/decision/README.zh.md) 与 `game-agent run` 所使用的 [`ModelAdapter`](../../core/decision/README.zh.md) 端口。它将 `ModelRequest`（`system`、`user`、函数工具与 `maxOutputTokens`）序列化为 Chat Completions 请求，收集解析失败的工具参数至 `malformedCalls`，映射缓存命中 token 用量，并通过 `GameAgentError` 收敛 HTTP 异常。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

### 适用场景

当无头游戏客户端运行时（`apps/cli` `run` 命令、`AgentRuntime` 搭配 `DecisionEngine`）需要对接 OpenAI 兼容模型网关（如 vLLM、OpenAI、Ollama 或本地代理）时选用本包。若驱动基于微内核的多轮流式对话循环，请改用 `@game-agent/llm` 配合 `@game-agent/llm-messages`。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入并构造 `OpenAiCompatibleModelAdapter`：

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

`complete(request, signal)` 返回包含文本回复、已解析 `toolCalls`、格式错误调用列表 `malformedCalls` 及可选 `usage` 的 `ModelResponse`；非 2xx HTTP 状态会附带至多 300 字符响应体片段（`ERROR_BODY_LIMIT`）抛出 `GameAgentError`。

缺失或空的参数串属于格式错误。无参数工具也需传入 `{}`。token 计数不完整、为负或相互矛盾时，用量保持未知。HTTP 错误片段在截断前会遮盖与配置密钥完全相同的字符串。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

该适配器直接基于标准 `fetch`（可通过 `OpenAiCompatibleConfig.fetch` 注入测试替身）以及 `@game-agent/contracts` + `@game-agent/decision` 实现，确保没有任何第三方模型 SDK 类型泄漏到 `llm` 分层边界之外。遇到无法通过 `JSON.parse` 解析的工具调用参数时，适配器会将其完整记录到 `malformedCalls`，而非直接抛错或静默丢弃。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `OpenAiCompatibleConfig` 与 `OpenAiCompatibleModelAdapter.complete` 实现 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — LLM 适配器包组概览。
- [`@game-agent/decision`](../../core/decision/README.zh.md) — 消费 `ModelAdapter` 端口的 `DecisionEngine`。
- [模型接入子系统](../../../docs/subsystems/llm.zh.md) — 模型适配器边界与 SDK 隔离规则。

-----

<a id="model-experience"></a>
## 模型体验

### Chat Completions 请求序列化（`complete`）

#### 模型看到什么

模型端点收到一条 `system` 消息、一条 `user` 消息、按 `ModelRequest.tools` 原序映射的 OpenAI `type: 'function'` 工具定义数组，以及 `max_tokens`（及可选 `temperature`）。

#### Token 影响

仅发送单次有界决策所需的系统与观察载荷，并回传助手文本、`tool_calls` 与用量统计（`inputTokens`、`outputTokens`、`cachedInputTokens`）。

#### KV Cache 影响

由于 `DecisionEngine` 固定系统规则前缀并按确定顺序排列工具列表，本适配器原样转发请求结构后可让兼容服务端自动命中前缀 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

本包聚焦行为树单次决策所需的非流式补全子集：

- 仅实现非流式 `/chat/completions` 调用（单条 `system` 加单条 `user` 消息）；多轮流式与 Anthropic Messages 扩展能力由 `@game-agent/llm-messages` 承担。
- 失败响应错误消息中的 HTTP Body 片段默认截断为 `ERROR_BODY_LIMIT`（`300` 字符）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
