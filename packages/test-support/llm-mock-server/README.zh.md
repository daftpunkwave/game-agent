---
description: "可编程 HTTP 模拟 LLM 服务器与命令行工具，输出 OpenAI 兼容流式响应及确定性传输错误。"
kind: "package-library"
---

# @game-agent/llm-mock-server

[English](README.md) | 中文

## 概述

`@game-agent/llm-mock-server` 实现 `MockLlmServer`、`startMockLlmServer`、`parseMockLlmCliArgs`、`MOCK_LLM_BEHAVIORS` 与 `CONNECTION_REFUSED_BEHAVIOR`，通过本地 HTTP 提供 OpenAI 兼容对话/流式响应或模拟传输故障。集成测试与冒烟脚本通过编程调用或 CLI 启动该服务器，以在不触发外部 API 调用的情况下测试模型适配器。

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

### 何时使用

需要端到端测试 OpenAI 兼容 HTTP 适配器、重试逻辑、超时处理或连接拒绝错误时选择 `@game-agent/llm-mock-server`；若仅需进程内重放录制的 `llm/stream` 夹具，请改用 `@game-agent/llm-replay`。

### 入口点

在测试准备阶段通过 `startMockLlmServer` 启动临时服务器并在清理阶段关闭；`MOCK_LLM_BEHAVIORS` 支持选项见 [`src/index.ts`](src/index.ts)。

```ts
import { startMockLlmServer } from '@game-agent/llm-mock-server'

const server = await startMockLlmServer({ behavior: 'ok' })
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本库将服务器请求处理、CLI 参数解析与独立可执行入口拆分到各自模块中。

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 核心 `MockLlmServer`、`startMockLlmServer`、`MOCK_LLM_BEHAVIORS` 与 `CONNECTION_REFUSED_BEHAVIOR` |
| [`src/cli.ts`](src/cli.ts) | `parseMockLlmCliArgs` 与 CLI 运行逻辑 |
| [`src/bin.ts`](src/bin.ts) | 独立可执行二进制入口 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [LLM Replay 包](../llm-replay/README.zh.md) — 进程内 `llm/stream` 重放替代方案。
- [LLM 包组](../../llm/README.zh.md) — 基于本服务器测试的 OpenAI 兼容模型适配器。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `MockLlmServer` 在测试中模拟确定性服务器响应，而不执行真实推理或格式化智能体提示词。

#### KV Cache 影响

本地模拟响应不与真实推理服务器通信，也不消耗提供方 KV cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 仅实现 `MOCK_LLM_BEHAVIORS` 中定义的测试行为，而非完整还原外部提供方 API。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
