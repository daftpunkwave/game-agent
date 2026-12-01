---
description: "与厂商无关的流式 LLM 运行时（ctx.llm），提供标准消息块、分片组装器与可拦截瀑布流。"
kind: "package-reference"
---

# @game-agent/llm

[English](README.md) | 中文

## 概述

`@game-agent/llm` 定义了与模型厂商无关的核心服务 `LlmRuntime`（`ctx.llm`），供 agent loop（智能体循环）插件注册适配器、查询模型能力、准备调用参数并流式消费响应。该包还导出不可变消息构造器（`createUserMessage`、`createAssistantMessage`）、流式组装器 `BlockAssembler`、紧凑的 `AssistantStreamRecord` 压缩存储、`llm/stream` 拦截瀑布流及 Typert 远程模型发现接口。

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

### 何时选择

当内核 agent 插件需要流式调用 LLM（大语言模型，如 `@game-agent/agent-loop`、`@game-agent/compaction-basic`）、在 `llm/stream` 上拦截重试或回放，或向 `ctx.llm` 注册提供方适配器时选用本包。若只需行为树节点的无状态单次模型决策，请改用 `@game-agent/decision`。

### 最小配置

`@game-agent/llm` 默认导出 `LlmRuntime`，无需必填插件配置（`config: {}`）：

```ts
import LlmRuntime from '@game-agent/llm'

ctx.plugin(LlmRuntime)
const providers = ctx.llm.listProviders()
```

还提供 `./types`、`./message`、`./assistant-stream`、`./typert` 与 `./remote` 子路径导出；完整流式与消息契约见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`LlmRuntime` 将底层线协议与调用方彻底隔离：适配器只需实现 `prepareCall` 与产出 `StreamChunk` 异步迭代器的 `stream(options)`，请求调度统一经由 `llm/stream` 瀑布流事件流转，使重试、上下文压缩（compaction）与回放插件可无侵入接入。不可变消息构造器（`message.ts`）强制标注来源（`MessageSourceMap`），`callConfigEquals` 校验影响缓存的请求头等价性，而 `AssistantStreamAccumulator` 以紧凑结构留存原始流用于回放。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LlmRuntime`（`ctx.llm`）、`LlmError`、适配器注册、调用准备与模型发现 |
| [`src/types.ts`](src/types.ts) | 标准 `ContentBlock`、`RequestMessage`、`ToolSchema`、`StreamChunk` 及注册变更事件 |
| [`src/message.ts`](src/message.ts) | 不可变消息构造（`freezeMessage`）、`MessageSourceMap` 与纯文本提取 |
| [`src/assembler.ts`](src/assembler.ts) | 将增量流分片聚合成完整助手消息的 `BlockAssembler` |
| [`src/assistant-stream.ts`](src/assistant-stream.ts) | 紧凑流日志 `AssistantStreamRecord` 及其展开读取辅助（`./assistant-stream`） |
| [`src/content.ts`](src/content.ts) | 图片、文件与工具更新的内容块投影逻辑 |
| [`src/call-config.ts`](src/call-config.ts) | `LlmCallConfig`、`callConfigEquals` 与 loop 请求标记 |
| [`src/retry-policy.ts`](src/retry-policy.ts) | `RetryPolicySchema` 与 `normal`/`always` 退避策略解析 |
| [`src/attribution.ts`](src/attribution.ts) | `APP_IDENTITY` 与 `User-Agent` 归属头（读取 `GAME_AGENT_USER_AGENT_SUFFIX`） |
| [`src/error.ts`](src/error.ts) | 统一故障码常量 `LLM_FAILURE_CODES`（上下文超限、图片卸载需求、配额超限等） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`llm/`](../README.zh.md) — 模型适配器与计量包组概览。
- [`@game-agent/llm-messages`](../llm-messages/README.zh.md) — 挂载到 `ctx.llm` 的 Messages API 具体适配器库。
- [`@game-agent/agent-loop`](../../core/agent-loop/README.zh.md) — 基于 `ctx.llm` 驱动多轮对话循环的核心消费者。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；具体发送给模型的格式与流控制由注册到 `ctx.llm` 的适配器及 `llm/stream` 拦截器负责，本包仅定义中立消息模型与请求头等价校验，自身不添加任何提示词内容。

#### KV Cache 影响

`callConfigEquals` 与稳定的 `Message` 归属结构有助于保持采样与路由请求头稳定，减少下游组装提示词时发生意外前缀缓存失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

流式调用能力依赖外部注册适配器及环境变量合法性：

- 必须先注册至少一个提供方适配器（`registerAdapter`），否则 `prepareCall` 与流式调用均会报错。
- 若设置了环境变量 `GAME_AGENT_USER_AGENT_SUFFIX`，其值必须符合 RFC 9110 product token 规范，否则会在构建请求头时抛错。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
