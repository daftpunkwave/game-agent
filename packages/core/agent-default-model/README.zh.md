---
description: "默认模型选择服务（@game-agent/agent-default-model）：在 ctx.agentDefaultModel 上维护易变的 provider、model 与 reasoningEffort 默认配置。"
kind: "package-reference"
---

# @game-agent/agent-default-model

[English](README.md) | 中文

## 概述

`@game-agent/agent-default-model` 提供 `ctx.agentDefaultModel`（`AgentDefaultModelConfig`），用于保存新创建 Agent 未显式指定会话模型时采用的共享易变默认模型选择（`provider`、`model` 与可选 `reasoningEffort`）。调用方通过 `currentSelection()` 同步读取当前配置，并在挂载 `@game-agent/config-editor` 时通过 `saveSelection()` 按提交顺序持久化默认模型变更。当 CLI、宿主或界面多个入口需要共享同一份可配置默认模型时，选用本包。三个配置字段均声明为 `.volatile()`，热更新无需重启插件。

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

在部署配置中挂载一次 `@game-agent/agent-default-model` 并提供必填的 `provider` 与 `model`，即可向环境注入 `ctx.agentDefaultModel`。

### 适用场景

当 CLI、Web 界面与 subagent 等多个入口需要共用一份由易变配置和可选 `configEditor` 持久化支撑的默认 `ModelSelection` 时，选用 `@game-agent/agent-default-model`。若所有入口都在 `@game-agent/agent-loop` 中显式锁定模型，则本服务可省略。

### 最小配置

在 Kernel YAML 中配置 `provider`、`model` 及可选的 `reasoningEffort`：

```yaml
- id: agent-default-model
  name: '@game-agent/agent-default-model'
  config:
    provider: openai
    model: gpt-4o
    reasoningEffort: medium
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `provider` | `Volatile<string>` | 必填 | 已注册的 LLM 提供方路由标识 |
| `model` | `Volatile<string>` | 必填 | 提供方侧的模型标识符 |
| `reasoningEffort` | `Volatile<string \| undefined>` | `undefined` | 可选推理强度标识（`ReasoningEffortId`）；省略时遵循提供方默认设置 |

`AgentDefaultModelConfig`、`Config`、`currentSelection()` 与 `saveSelection()` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明易变配置读取与串行保存写入机制；配置方式见[使用本包](#use-this-package)。

### 设计概念

`AgentDefaultModelConfig` 注册为 `ctx.agentDefaultModel`（`Service`），并将 `Config` 的全部三个字段标记为 `.volatile()`，使 `@game-agent/kernel-loader` 无需销毁重建 fiber 即可热提交变更。`currentSelection()` 读取各易变引用的 `.get()` 并构造独立的 `ModelSelection` 对象。`saveSelection(next)` 将写操作串联在内部 `saves` Promise 队列中，调用 `this.ctx.get('configEditor')?.edit(this.ownerContext.fiber.entry, () => config)`；若缺少 `fiber.entry` 或 `configEditor` 则直接返回。当 `@game-agent/settings` 存在时，服务还会调用 `settings.configure({ auto: false }, ownerContext.fiber)`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentDefaultModelConfig`（`ctx.agentDefaultModel`）、`Config` schema、`currentSelection()` 与 `saveSelection()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/agent`](../agent/README.zh.md) — 定义从 `ctx.agentDefaultModel` 读取的 `ModelSelection` 类型。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 未显式指定模型时回退到 `ctx.agentDefaultModel` 的具体 agent 工厂。
- [`@game-agent/config-editor`](../../boot/config-editor/README.zh.md) — `saveSelection()` 使用的可选配置持久化服务。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/agent-loop` 与 `@game-agent/llm` 间接影响：`@game-agent/agent-default-model` 不注入任何提示词文本或工具 schema，但决定新建会话默认采用的 `provider`、`model` 与 `reasoningEffort`。

#### KV Cache 影响

无直接影响；运行期修改默认模型仅作用于新建且未持久化 `modelSelection` 的会话，不会改动已有会话的缓存前缀，除非显式调用 `agent.model.set()`。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了基于插件配置的存储模型：

- **缺少加载器条目或 `configEditor` 时 `saveSelection()` 为空操作**：若脱离 `@game-agent/kernel-loader` 编程挂载或未挂载 `@game-agent/config-editor`，`saveSelection()` 会直接返回而不落盘。
- **加载时强制要求 `provider` 与 `model`**：`Config` 将 `provider` 与 `model` 标记为 `.required()`，缺失会在加载阶段触发校验失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
