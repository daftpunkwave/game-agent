---
description: "人工使用的 /goal 斜杠命令插件（command-goal）：基于 ctx.goals 创建、编辑、暂停、恢复或清除同会话目标。"
kind: "package-reference"
---

# @game-agent/command-goal

[English](README.md) | 中文

## 概述

`@game-agent/command-goal` 是一个 Kernel 插件（`name = 'command-goal'`），在 `ctx.commands` 上基于 `ctx.goals` 注册 `/goal` 斜杠命令。操作者可查看当前目标（`/goal`）、创建目标（`/goal <objective>`）、编辑目标（`/goal edit <objective>`）、暂停、恢复或清除目标，并在创建或编辑时附带参考附件。当人工用户需要通过 CLI（命令行界面）或界面命令直接管理同会话目标时，选用本包。在非创建/非编辑子命令中携带附件或触发非法状态转换时，命令会返回面向用户的错误提示。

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

将 `@game-agent/command-goal` 与 `@game-agent/commands`、`@game-agent/goal` 一同挂载，即可向交互式命令适配器暴露 `/goal`。

### 适用场景

当需要由人工通过确定性斜杠命令控制同会话目标、而不依赖模型调用 `create_goal` 或 `update_goal` 时，选用 `@game-agent/command-goal`。若同时需要模型自主管理目标，请搭配 [`@game-agent/tool-goal`](../tool-goal/README.zh.md) 使用。

### 最小配置

在 Kernel YAML 中挂载本插件（无 `Config` 配置项）：

```yaml
- id: command-goal
  name: '@game-agent/command-goal'
```

[`src/index.ts`](src/index.ts) 注册的子命令如下：

| 命令 | 动作 |
|---|---|
| `/goal` | 展示当前目标状态、目标文本、已开始轮次、激活态与可用后续命令 |
| `/goal <objective>` | 创建新目标（仅当无目标或当前目标为 `complete` 时允许） |
| `/goal edit <objective>` | 更新目标文本（若当前目标为 `complete` 则转为创建新目标） |
| `/goal pause` | 暂停当前活跃目标并解除延续激活态 |
| `/goal resume` | 恢复并激活 `active`（未激活）、`paused` 或 `blocked` 目标 |
| `/goal clear` | 清除当前目标槽位 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `/goal` 的命令解析与 `ctx.goals` 调用流程；使用方式见[使用本包](#use-this-package)。

### 设计概念

`apply(ctx)` 向 `ctx.commands` 注册单个命令（`definitionId` 为 `'@game-agent/command-goal'`，`name` 为 `'goal'`，`attachments: true`）。`parseGoalCommand` 不区分大小写地识别 `clear`、`pause`、`resume` 与 `edit <objective>` 控制动词，其余非空文本一律视为新目标内容。当创建或编辑命令携带编辑器附件时，`submitObjectiveAttachments` 通过 `invocation.agent.followup()` 在下一轮前以 `user/message`（`source: { kind: 'user' }`）提交附件，从而避免 `@game-agent/goal` 自身存储附件状态。除 `GOAL_STATE_CORRUPT` 外，其余 `GoalError` 都会转换为提示用户运行 `/goal` 查看可用指令的友好错误结果。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject = ['commands', 'goals']`、命令解析器、附件转发与 `apply()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/goal/`](../README.zh.md) — 同会话目标体系总览。
- [`@game-agent/goal`](../goal/README.zh.md) — 底层 `ctx.goals` 状态机与比较并交换服务。
- [`@game-agent/tool-goal`](../tool-goal/README.zh.md) — 面向模型的配套工具（`get_goal`、`create_goal`、`update_goal`）。

-----

<a id="model-experience"></a>
## 模型体验

通过 `submitObjectiveAttachments()` 间接影响：`/goal` 不注册任何模型工具或系统提示词段落，仅当用户随 `/goal <objective>` 或 `/goal edit <objective>` 提交附件时，才向对话追加一条包含 `'Reference attachments for the goal objective.'` 的 `user/message`。

#### KV Cache 影响

常规 `/goal` 查询或控制指令对缓存无影响；创建或编辑时附带文件仅在对话尾部追加一条普通 `user/message`，不会破坏系统提示词前缀缓存。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源自 `/goal` 命令语法与 `ctx.goals` 规则：

- **保留控制关键词**：若目标正文恰好为 `clear`、`pause`、`resume` 或以 `edit ` 开头，会被解析为控制子命令而非目标文本。
- **附件仅限创建与编辑**：在 `/goal`、`/goal pause`、`/goal resume` 或 `/goal clear` 中携带附件会被命令直接拒绝。
- **不支持在 `/goal` 中指定轮次上限**：`/goal` 创建与编辑仅沿用 `ctx.goals` 的默认上限，未提供设置 `maxGoalRounds` 的命令参数。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
