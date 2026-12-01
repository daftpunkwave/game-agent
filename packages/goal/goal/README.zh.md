---
description: "事件溯源同会话目标服务（ctx.goals）：提供比较并交换版本控制、回放投影与进程本地延续激活态。"
kind: "package-reference"
---

# @game-agent/goal

[English](README.md) | 中文

## 概述

`@game-agent/goal` 提供 `ctx.goals`（`GoalService`）插件，在 Agent 自身的会话日志中存储并变更单个持久化目标。该服务通过比较并交换校验推进状态变更（`create`、`edit`、`pause`、`resume`、`complete`、`block`、`clear`），向客户端暴露裁剪后的 `goal` 会话投影，并维护进程本地的 `armed`/`disarmed` 激活态。在挂载 `@game-agent/command-goal`、`@game-agent/tool-goal` 或 `@game-agent/goal-round-driver` 时，必须同时挂载本包。在 agent 创建、会话恢复或 fork 后，激活态始终重置为 `disarmed`，须显式恢复后才会继续自动运行。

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

在部署配置中随 `@game-agent/agent` 与 `@game-agent/session-projection` 一并挂载 `@game-agent/goal`，即可向命令、工具与轮次驱动器提供 `ctx.goals`。

### 适用场景

当长周期任务需要在会话自身的 `goal/change` 事件流（而非外部数据库）中跟踪阶段、目标描述与轮次预算时，选用 `@game-agent/goal`。本包仅负责持久化状态与激活态管理；如需自动执行延续轮次，请同时挂载 [`@game-agent/goal-round-driver`](../goal-round-driver/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/goal`，可按需覆盖默认轮次上限：

```yaml
- id: goal
  name: '@game-agent/goal'
  config:
    defaultMaxGoalRounds: 256
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `defaultMaxGoalRounds` | `number` | `256` | `create()` 未指定 `maxGoalRounds` 时采用的正安全整数轮次上限 |

`GoalService` 方法、`Config` 与 `goalProjectionDefinition` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明持久化目标状态与运行时激活态的实现机制；外部使用约定见[使用本包](#use-this-package)。

### 设计概念

`GoalService` 向 `ctx.sessionProjections` 注册 `goalProjectionDefinition`（键名为 `'goal'`，`stateVersion` 为 `6`），并将每次变更作为 `goal/change` 事件追加到所属 `Session`。每次变更均要求目标 `Agent` 在 `ctx.agents` 中处于存活状态，并校验 `GoalRef`（`id` + `revision`）以实现比较并交换安全保障，违反约束时抛出 `GoalError`（`GOAL_STALE_REVISION`、`GOAL_ALREADY_EXISTS`、`GOAL_INVALID_TRANSITION` 或 `GOAL_STATE_CORRUPT`）。由于自动延续权限属于进程本地状态，服务使用 `WeakMap<Session, GoalRuntimeState>` 追踪 `armed` 与 `disarmed`：`agent/created` 触发时默认置为 `disarmed`，`disarm()` 仅清除运行时授权而不写日志，而 `resume()` 会在 `roundsStarted < maxGoalRounds` 时重新激活 `active`、`paused` 或 `blocked` 目标。`GoalService` 还通过 `TypertRemoteService` 暴露 `@Remote` 方法（`get`、`edit`、`pause`、`resume`、`complete`、`clear`），并派发作用域隔离的 `goal/changed` 与 `goal/activation-changed` 事件。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `GoalService`（`ctx.goals`）、`Config`、`goalProjectionDefinition` 及 `@Remote` 方法 |
| [`src/domain.ts`](src/domain.ts) | 宿主侧 `GoalOperation`、`GoalChangeMeta`、`GoalErrorCode`、`GoalMessageSource` 与 `goal/changed` 事件 |
| [`src/fold.ts`](src/fold.ts) | 严格事件解码器（`decodeGoalChange`）与回放折叠逻辑（`foldGoal`、`applyGoalEvent`） |
| [`src/runtime.ts`](src/runtime.ts) | `GOAL_CHANGE_VERSION`、`GoalId` 品牌构造函数与 `GoalError` |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `GoalView`、`GoalProjection`、`GoalProjectionState` 与 `goal/activation-changed` 事件 |
| [`src/client.ts`](src/client.ts) | 浏览器端安全重导出 `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/goal/`](../README.zh.md) — 四包目标体系总览。
- [`@game-agent/goal-round-driver`](../goal-round-driver/README.zh.md) — 消费 `ctx.goals` 推进自动延续轮次。
- [`@game-agent/command-goal`](../command-goal/README.zh.md) — 基于 `ctx.goals` 提供人工 `/goal` 斜杠命令。
- [`@game-agent/tool-goal`](../tool-goal/README.zh.md) — 基于 `ctx.goals` 提供 `get_goal`、`create_goal` 与 `update_goal` 工具。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/goal-round-driver` 与 `@game-agent/tool-goal` 间接产生影响：`@game-agent/goal` 本身不注册任何工具或系统提示词段落，也不直接构造 LLM（大语言模型）消息，仅负责记录 `goal/change` 事件并向下游插件提供 `GoalView` 投影。

#### KV Cache 影响

无直接影响。`GoalService` 不产生提示词段落或工具 schema；追加 `goal/change` 事件本身不会改动聊天消息历史，直到驱动器或工具注入上下文时才会发生变更。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了单会话单目标与进程本地激活的设计边界：

- **单会话仅支持一个当前目标**：每个会话最多持有一个当前目标槽位；除非现有目标处于 `complete` 状态或已被显式清除，否则新建目标会以 `GOAL_ALREADY_EXISTS` 失败。
- **延续激活态仅存于进程本地**：`armed` 状态保存在进程内 `WeakMap` 中，在 agent 创建、会话恢复或 fork 后均初始化为 `disarmed`，必须显式调用 `resume()` 才能恢复自主延续。
- **服务调用要求存活 agent 实例**：`GoalService` 变更方法要求目标 `Agent` 当前已注册在 `ctx.agents` 中，否则抛出 `GOAL_AGENT_NOT_LIVE`。
- **subagent 会话不允许托管目标**：在 `origin === 'subagent'` 的会话上创建目标会被领域规则拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
