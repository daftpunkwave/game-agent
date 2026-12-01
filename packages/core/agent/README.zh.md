---
description: "存活 Agent 注册表插件（@game-agent/agent）：定义 Agent 接口、工厂委托、AsyncLocalStorage 发起方作用域、轮次边界投影与 agent/* 生命周期事件。"
kind: "package-reference"
---

# @game-agent/agent

[English](README.md) | 中文

## 概述

`@game-agent/agent` 提供 `ctx.agents`（`AgentRegistry`），在模块化内核循环中承担存活 Agent 的抽象注册表、工厂委托中心与事件词汇表角色。它将公共 `Agent` 约定（收件箱 `steer`/`followup`/`inject`、`cancel`、`whenIdle`、`model`、`runInInitiator`）与具体驱动实现（`@game-agent/agent-loop`）解耦。当插件需要查询或向 agent 发送消息、监听作用域隔离的 `agent/*` 事件（`agent/created`、`agent/pre-step`、`agent/turn-end`、`agent/model-changed`、`agent/disposed`）时，应依赖本包。同一时间仅允许注册一个 `AgentFactory`，未注册前 `create()`/`resume()` 会失败。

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

在部署中随 `@game-agent/session-projection` 及具体驱动（如 `@game-agent/agent-loop`）一并挂载 `@game-agent/agent`，即可对外提供 `ctx.agents`。

### 适用场景

当能力插件、命令或工具需要查找存活 agent（`ctx.agents.get(id)`）、订阅作用域隔离的 `agent/*` 事件、通过工厂创建或恢复句柄（`ctx.agents.create()` / `ctx.agents.resume()`），或读取 `currentInitiator()` 而无需直接耦合 `@game-agent/agent-loop` 时，选用 `@game-agent/agent`。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/agent`（无 `Config` 配置项）：

```yaml
- id: agent
  name: '@game-agent/agent'
```

`AgentRegistry`、`Agent`、`AgentFactory` 及全部 `agent/*` 事件约定见 [`src/index.ts`](src/index.ts) 与 [`src/runtime-types.ts`](src/runtime-types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明工厂委托、发起方追踪、投影注册与归档准入机制；公共用法见[使用本包](#use-this-package)。

### 设计概念

`AgentRegistry`（`inject = ['sessionProjections']`）按 `SessionId` 索引存活 `Agent` 实例，向 `ctx.sessionProjections` 注册 `turnBoundaryProjectionDefinition` 与 `modelSelectionProjectionDefinition`，并安装 `installTurnArchiveAdmission()` 以阻止工作区归档打断进行中的轮次。具体驱动通过 `setFactory()` 提供 `create` 与 `resume` 实现，而 `register()` / `enter()` / `announce()` 在同步创建监听器抛错时执行回滚。`AsyncLocalStorage<Agent>` 负责跨异步调用链追踪 `currentInitiator()`（`requireInitiator()`）；`agentEvents` 与 `assembleContextFor` 则绑定 `@game-agent/scope` 载体，确保 agent 级监听器只接收目标 agent 的事件与提示词组装。`foldConsumedWork()` 用于判定被中断或空转的轮次是否实际消耗了模型/工具工作量。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentRegistry`（`ctx.agents`）、`AgentFactory`、`AgentHandle` 与发起方追踪 |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `AgentOptions`、`PreStepDecision`、`RequestErrorAction`、`Inbox` 与 `agent/*` 事件 |
| [`src/types.ts`](src/types.ts) | 纯类型 `Agent`、`InboxTarget`、`InboxState`、`TurnBoundaryProjection` 与 `ModelSelection` |
| [`src/dispatch.ts`](src/dispatch.ts) | `agentCarrier`、`agentEvents`、`emitAgentEvent()` 与 `assembleContextFor()` |
| [`src/model-selection.ts`](src/model-selection.ts) | `AgentModel`、`modelSelectionProjectionDefinition` 与 `installModelSelection()` |
| [`src/projection.ts`](src/projection.ts) | 折叠开放轮次与步骤状态的 `turnBoundaryProjectionDefinition` |
| [`src/consumed-work.ts`](src/consumed-work.ts) | 统计中断轮次工作量消耗的 `ConsumedWork` 与 `foldConsumedWork()` |
| [`src/archive-admission.ts`](src/archive-admission.ts) | 在轮次未结束时拦截归档的 `installTurnArchiveAdmission()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 具体的 `AgentFactory` 与 `ReactLoopAgent` 实现。
- [`@game-agent/session`](../session/README.zh.md) — 支撑每个 `Agent` 的事件溯源会话存储。
- [`@game-agent/scope`](../scope/README.zh.md) — `agentEvents` 与 `assembleContextFor` 所使用的作用域键与事件载体。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/agent-loop` 与 `@game-agent/system-prompt` 间接产生影响：`@game-agent/agent` 本身不直接持有 LLM 适配器或提示词段落，而是提供 `assembleContextFor()` 按 agent 的会话与作用域路由提示词组装，并提供模型选择投影及 `agent/pre-step` 拦截钩子。

#### KV Cache 影响

无直接影响；`agent/model-changed` 通知与 `assembleContextFor()` 允许下游插件感知模型切换或参与上下文组装，而不直接修改基础 `AgentRegistry`。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了单工厂委托与发起方作用域模型：

- **依赖外部 `AgentFactory`**：除非 `@game-agent/agent-loop` 等具体驱动已调用 `setFactory()` 注册工厂，否则 `ctx.agents.create()` 与 `ctx.agents.resume()` 会失败。
- **每个注册表至多绑定一个工厂**：`AgentRegistry` 同一时刻仅允许挂载一个活跃 `AgentFactory`，并在所属上下文卸载时自动清除。
- **同步 `agent/created` 监听器内不得等待 `agent.whenIdle()`**：创建过程会在所有 `agent/created` 监听器完成前阻塞入队输入，在监听器中等待 `whenIdle()` 会导致死锁。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
