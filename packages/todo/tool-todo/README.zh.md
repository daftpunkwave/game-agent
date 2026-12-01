---
description: "面向模型的 todo_write 工具与 todos 会话投影，在事件溯源会话日志中以最后写入覆盖方式存储任务清单。"
kind: "package-reference"
---

# @game-agent/tool-todo

[English](README.md) | 中文

## 概述

`@game-agent/tool-todo` 注册 `todo_write` 工具与 `todos` 会话投影，使 agent（智能体）能够维护可见的多步骤任务清单。每次调用都会校验去重后的非空任务描述，并向调用方会话追加一条 `todo/write` 事件以整表替换当前清单。部署配置必须显式设置 `allowParallelInProgress`，以决定允许多个并发 `in_progress` 任务还是强制单任务推进。没有归属会话的非 agent 调用会被拒绝并抛出 `ToolContextUnavailableError`。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在已提供 `tools` 与 `sessionProjections` 服务的任意 kernel（插件内核）profile 或上下文中挂载 `@game-agent/tool-todo`。

### 何时选用

当 agent 执行多步骤任务且运维人员或 UI 需要从持久化会话事件推导当前轮次（turn）的任务进度清单时，选用本包。若无头单步部署无需任何界面观测 `todos` 投影，可跳过本包；若任务需跨独立轮次与自主目标轮次持续存在，请改用 `@game-agent/goal`。

### 最小配置

在 `game-agent.patch.yml` 中挂载（如 `@game-agent/base` 中的配置），或通过 `ctx.plugin(...)` 挂载；`allowParallelInProgress` 为必填项，无默认值：

```yaml
- id: tool-todo
  name: '@game-agent/tool-todo'
  config:
    allowParallelInProgress: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `allowParallelInProgress` | `boolean` | 必填 | 为 `true` 时允许多个 `in_progress` 项用于并行工作；为 `false` 时拒绝超过 1 个 `in_progress` 项的调用并调整工具描述。 |

`Config` schema、`TodoItem` 类型及客户端安全的 `./client` 重导出详见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本插件结合带 schema 校验的 `tools` 注册与由仅日志型 `todo/write` 会话事件驱动的最后写入覆盖式 `sessionProjections` 投影单元。

### 设计理念

- **整表校验**：`toTodoList()` 对每条 `content` 做首尾去空白处理，遇到空字符串或重复内容时抛出 `ToolArgsError`，通过参数 schema 强制 `additionalProperties: false`，并在 `allowParallelInProgress` 为 `false` 时限制最多只能有 1 个 `in_progress` 项。
- **仅日志型会话持久化**：`todo_write` 调用 `exec.agent.session.append('todo/write', { todos })` 时不带 `surfaceOp`，从而在回放中保留清单的同时保持 `session.deriveMessages()` 完全不受影响。
- **投影生命周期**：`todos` 投影（`stateVersion: 2`、`summary: false`）初始值为 `null`，收到 `'todo/write'` 时覆盖状态，收到 `'turn/start'` 时重置为 `null`，而在 `'turn/end'` 时保留已完成清单以便展示。
- **类型隔离**：[`src/types.ts`](src/types.ts) 持有 `SessionEventMap` 与 `SessionProjectionMap` 扩展声明，[`src/client.ts`](src/client.ts) 将其作为 `./client` 纯类型导出，避免把 `zod` 或 `@game-agent/tools` 带入浏览器构建产物。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数式插件（`name`、`inject`、`Config`、`apply`）、`todo_write` 工具与 `todos` 投影注册 |
| [`src/types.ts`](src/types.ts) | `TodoItem` 接口及 `SessionEventMap` / `SessionProjectionMap` 类型扩展 |
| [`src/client.ts`](src/client.ts) | 供浏览器消费方使用的纯类型 `./client` 入口 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [待办分组总览](../README.zh.md) — 分组概述与相关会话工具。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 工具注册（`defineTool`）、参数校验与执行上下文。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 管理投影状态注册、版本号与线协议投递。
- [`@game-agent/session`](../../core/session/README.zh.md) — 存储 `todo/write` 快照的仅追加（append-only）事件日志。

-----

<a id="model-experience"></a>
## 模型体验

### todo_write

#### 模型看到什么

模型看到 `todo_write` 工具定义，其参数为必填数组 `todos`（元素包含 `content` 与三态 `status`：`'pending' | 'in_progress' | 'completed'`），描述文本随 `allowParallelInProgress` 切换并发提示，并在成功后返回文本摘要（`Updated todo list: <n> pending, <n> in progress, <n> completed.`）。

#### Token 影响

在工具列表中增加 `todo_write` 的入参与出参 JSON Schema，每次更新向对话追加一次工具调用与工具结果块；`todo/write` 会话事件仅作 UI 日志记录，不会向派生的对话历史增加任何 token。

#### KV Cache 影响

在 `allowParallelInProgress` 取值固定时，`todo_write` 的工具 schema 与描述在多轮之间保持恒定，维持静态工具声明前缀的缓存稳定性；工具调用与结果仅追加在对话尾部。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`tests/tool-todo.spec.ts`](tests/tool-todo.spec.ts) 验证的当前限制如下：

- `allowParallelInProgress` 在 schema 中没有默认值，必须在插件配置中显式提供。
- `todo_write` 始终执行整表替换（最后写入覆盖）；不支持增量补丁或条目 id，且所有条目的去空白 `content` 必须互不重复。
- 没有 `exec.agent` 的调用（无归属会话的非 agent 调用方）会因 `ToolContextUnavailableError`（`TOOL_CONTEXT_UNAVAILABLE`）失败。
- `todos` 会话投影在每次 `'turn/start'` 事件时重置为 `null`，且被排除在会话摘要载荷之外（`summary: false`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
