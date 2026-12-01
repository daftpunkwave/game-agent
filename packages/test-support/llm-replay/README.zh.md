---
description: "在测试中使用录制的 JSONL 重放脚本拦截 llm/stream 调用的内核插件。"
kind: "package-reference"
---

# @game-agent/llm-replay

[English](README.md) | 中文

## 概述

`@game-agent/llm-replay`（`name = 'llm-replay'`，`inject = ['llm']`）在内核容器内拦截 `llm/stream` 请求，并重放来自 `GAME_AGENT_SNAPSHOT_FILE` 或 `GAME_AGENT_SNAPSHOT_OVERRIDE` 的录制 JSONL 块脚本。快照套件将其与 `installLlmReplay`、`loadSessionScripts` 及 `deriveReplayScript` 配合使用，实现离线确定性测试运行。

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

在测试容器中安装 `llm-replay`，以用确定性录制响应块替代真实模型流式推理。

### 何时使用

需要在进程内进行确定性快照重放（拦截 `llm/stream`）时选择 `@game-agent/llm-replay`；若需测试 HTTP 传输行为、请求头或连接错误，请改用 `@game-agent/llm-mock-server`。

### 最小配置

挂载本插件或调用 `installLlmReplay`；默认配置解析自 [`src/index.ts`](src/index.ts) 中定义的 `GAME_AGENT_SNAPSHOT_FILE` 与 `GAME_AGENT_SNAPSHOT_OVERRIDE`。

```ts
import * as llmReplay from '@game-agent/llm-replay'

ctx.plugin(llmReplay, {})
```

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

所有重放脚本加载、会话派生、节流控制与 `llm/stream` 拦截逻辑均位于 [`src/index.ts`](src/index.ts)。

### 设计理念

该插件注册一个 `llm/stream` 拦截处理器，通过 `deriveReplayScript` 与 `loadSessionScripts` 解析或加载 JSONL 重放块，并按 `paceMs` 控制的间隔发送录制数据块。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `llm-replay` 插件定义、`installLlmReplay`、`deriveReplayScript`、`loadSessionScripts` 与 `paceMs` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Session Snapshot 包](../session-snapshot/README.zh.md) — 由 `llm-replay` 驱动的快照测试套件。
- [LLM Mock Server 包](../llm-mock-server/README.zh.md) — 本地 HTTP 模拟替代方案。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `llm-replay` 在测试套件中重放预先录制的 `llm/stream` 数据块，而不调用在线语言模型。

#### KV Cache 影响

本地录制数据块重放无需远程提供方推理，不产生 KV cache 开销。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 当提示输入或工具契约与录制的 `GAME_AGENT_SNAPSHOT_FILE` 夹具不一致时，重放脚本将失效。

### 开发备注

<a id="dev-note"></a>

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
