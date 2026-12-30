---
description: "具体 React-loop agent 驱动与工厂插件（@game-agent/agent-loop）：驱动轮次循环、模型请求、工具批执行、收件箱持久化与有序停机。"
kind: "package-reference"
---

# @game-agent/agent-loop

[English](README.md) | 中文

## 概述

`@game-agent/agent-loop` 提供 `ctx.agentLoop`（`AgentLoop`），即 `@game-agent/agent` 的具体 `AgentFactory` 与 `ReactLoopAgent` 驱动实现。它协调作用域隔离的会话创建与恢复（`@game-agent/session` 及可选 `@game-agent/session-persistence`）、基于会话表面重建模型请求（`@game-agent/llm`）、系统提示词提交（`@game-agent/system-prompt`）、工具批调度（`@game-agent/tools`）、持久化收件箱投影以及拦截与重试钩子（`agent/pre-step`、`agent/request`、`agent/request-error`）。在基于微内核组装 agent 的任意部署中，选择本包作为默认驱动插件。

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

将 `@game-agent/agent-loop` 与 `agents`、`sessions`、`llm`、`tools`、`systemPrompt` 和 `sessionProjections` 一同挂载，即可注册活跃 `AgentFactory` 并按需启动声明式 `agents`。

### 适用场景

对话与工具执行场景可直接使用本插件。需要有界决策时，从 `@game-agent/agent-loop/proposals` 导入 `ProposalHost`，为每个参与者调用 `open(id, model)`，再通过各自的 `ProposalSession` 调用 `propose(input, signal)`。先释放各个会话，再释放宿主。游戏客户端由 [`@game-agent/agent-runtime`](../agent-runtime/README.zh.md) 管理这一生命周期。

`propose()` 返回的 Promise 解析为 `ProposalTurn`。循环从会话中的助手消息取得 `turn`。调用方可依据 `ProposalTurn.turn` 和 `calls` 中从 1 开始的调用序号，将后续动作结果与提案关联。工具回执只表示已收到提案。

`open(id, model)` 默认保留完整事件日志。长时间运行的内存会话可以调用 `open(id, model, retainedTurns)`，以正安全整数指定保留的轮数。所有已结束的轮次都计入上限，包括失败和取消的轮次。排队期间取消且尚未开始的请求不占名额。清理旧轮次后沿用原 Agent、Session 和固定指令，轮次号和事件序号继续递增。[会话窗口](../session/README.zh.md#use-this-package)拒绝持久化和 fork。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/agent-loop`，可配置 `maxParallelToolCalls` 与声明式 `agents` 列表：

```yaml
- id: agent-loop
  name: '@game-agent/agent-loop'
  config:
    maxParallelToolCalls: 10
    agents: []
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxParallelToolCalls` | `Volatile<number>` | `10` | 单步内并发安全工具调用的最大并发数（设为 `1` 时退化为串行执行） |
| `agents` | `Array` | `[]` | 启动时创建或恢复的声明式 agent 列表（`id`、可选 `sessionId` 或 `resumeSessionId`、`provider`、`model`、`reasoningEffort`、`maxTokens`、`cwd`） |

`AgentLoop`、`Config`、`CONFIGURED_AGENT_IDENTITIES_KEY` 与 `'agent-loop/config-start-failed'` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `AgentLoop` 如何管理生命周期、重建请求与持久化收件箱；配置方式见[使用本包](#use-this-package)。

### 设计概念

`AgentLoop` 实现 `AgentFactory`，注册 `inboxProjectionDefinition`（`inbox` 持久化投影），允许启动器通过 `configuredAgentIdentities` 覆盖声明式条目的会话标识，并利用 `FactoryOwnership` 统一跟踪所有存活 agent 与启动任务以保证有序停机。每个 `ReactLoopAgent` 都会派生一个 `@game-agent/scope` 子上下文，对从 `ReactLoopInbox` 认领的消息执行 `agent/pre-step` 拦截，通过 `@game-agent/system-prompt` 提交 `systemUpdates`，记录 `request/header` 快照，直接从 `session.surface` 推导消息历史并经 `ctx.llm` 流式输出 `AssistantStreamAttempt`，再调用 `ctx.tools.execute()` 执行工具批次，并在异常中断时使用 `interruptedTurnClosers()` 修补未闭合轮次与调用记录。

`new ProposalHost(ctx)` 使用应用的智能体注册表，在同一上下文中挂载缺少的服务。独立使用的 `new ProposalHost()` 自行管理插件内核。每个 `ProposalSession` 串行调用 `Agent.followup()`，确保只有当前轮次的工具 schema 生效。`ProposalExecutor` 在会话中记录每条提案及其接收回执，随后结束本轮。调用方负责校验提案并控制外部动作。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentLoop`（`ctx.agentLoop`）、`Config`、`FactoryOwnership` 与启停生命周期 |
| [`src/agent.ts`](src/agent.ts) | `ReactLoopAgent` 步进与轮次循环、请求重建、重试/错误钩子及工具循环 |
| [`src/proposals.ts`](src/proposals.ts) | `ProposalHost` 和 `ProposalSession` 管理相互隔离的 agent，并返回 `ProposalTurn` 结果 |
| [`src/proposal-adapter.ts`](src/proposal-adapter.ts)、[`src/proposal-executor.ts`](src/proposal-executor.ts) | 限定提供方只能收到当前决策的输入，并记录工具调用提案 |
| [`src/inbox.ts`](src/inbox.ts) | `ReactLoopInbox` 与 `inboxProjectionDefinition` 持久化收件箱投影 |
| [`src/assistant-stream.ts`](src/assistant-stream.ts) | `AssistantStreamAttempt` 进程内分帧与持久化流式累计器 |
| [`src/runtime-context.ts`](src/runtime-context.ts) | 负责提交动态运行时上下文快照的 `RuntimeContextProjection` |
| [`src/constants.ts`](src/constants.ts) | `DEFAULT_MAX_PARALLEL_TOOL_CALLS`（`10`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/agent`](../agent/README.zh.md) — 由 `AgentLoop` 实现的 `ctx.agents` 注册表与 `agent/*` 事件约定。
- [`@game-agent/session`](../session/README.zh.md) — 请求重建所依据的仅追加日志与 `SessionSurface`。
- [`@game-agent/system-prompt`](../system-prompt/README.zh.md) — 按步组装系统段落、动态上下文快照与工具定义。
- [`@game-agent/tools`](../tools/README.zh.md) — 受 `maxParallelToolCalls` 约束的工具批执行服务。

-----

<a id="model-experience"></a>
## 模型体验

### `ReactLoopAgent` 请求重建

#### 模型看到什么

`ReactLoopAgent` 从 `session.deriveMessages()` 重建请求，并通过 `ctx.llm` 流式接收响应。在提案轮次中，`ProposalAdapter` 只向提供方传递系统指令、最新用户消息、当前工具 schema 和输出 token 上限。保留轮数仅影响本地历史。

#### Token 影响

常规对话的提示词体积随会话消息与工具输出增长，直至压缩（compaction）或裁剪插件重写 `SessionSurface`。每个提案轮次调用一次模型，输入范围由当前请求限定。

#### KV Cache 影响

保持规范化的 `request/header`、稳定的 `systemPrompt` 前缀以及仅追加的 `session.surface` 轮次，可在同一轮多步调用与连续轮次间最大化复用 KV Cache 前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了具体循环与配置约定：

- **单条声明式 agent 配置中 `sessionId` 与 `resumeSessionId` 互斥**：`validateConfiguredAgents` 会拒绝同时指定 `sessionId` 与 `resumeSessionId` 的配置项，或在不同条目间重复使用同一会话标识。
- **依赖完整的六个核心服务**：`AgentLoop` 通过 `static inject = ['agents', 'sessions', 'llm', 'tools', 'systemPrompt', 'sessionProjections']` 声明依赖，缺少任一项均无法激活。
- **跨重启恢复依赖 `@game-agent/session-persistence`**：未挂载可选的 `sessionPersistence` 服务时，`AgentLoop` 仍可运行内存会话，但 `resume()` 与配置了 `resumeSessionId` 的条目将无法加载历史记录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
