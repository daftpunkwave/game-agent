---
description: "面向模型的目标工具插件（tool-goal）：注册 get_goal、create_goal 与 update_goal，并在执行期校验轮次权限。"
kind: "package-reference"
---

# @game-agent/tool-goal

[English](README.md) | 中文

## 概述

`@game-agent/tool-goal` 是一个 Kernel 插件（`name = 'tool-goal'`），向 `ctx.tools` 注册 `get_goal`、`create_goal` 与 `update_goal` 三个工具，并在 `ctx.systemPrompt` 中添加 `tool:goal` 策略段落。每次调用都会核验当前存活 agent 与开放轮次的事件切片：`create_goal`、`edit`、`pause` 与 `resume` 要求当前存在顶层直达人工消息，而 `complete` 与 `blocked` 也允许在目标自身获准的延续轮次中调用。当需要让模型自主识别、读取或结束同会话目标时，选用本包。自主轮次结束时，工具会注入 `<goal_complete>` 或 `<goal_blocked>` 收尾上下文引导模型向用户汇报。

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

将 `@game-agent/tool-goal` 与 `@game-agent/agent`、`@game-agent/goal`、`@game-agent/tools` 及 `@game-agent/system-prompt` 一同挂载，即可让 Agent 通过工具管理同会话目标。

### 适用场景

当需要模型根据直达人工指令自动创建长期目标、查询当前目标状态或在自主轮次中标记 `complete` / `blocked` 时，选用 `@game-agent/tool-goal`。若仅允许人工通过 [`@game-agent/command-goal`](../command-goal/README.zh.md) 的 `/goal` 命令管理目标，则无需挂载本包。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/tool-goal`，可按需配置模型自报 `blocked` 前的最少连续轮次数：

```yaml
- id: tool-goal
  name: '@game-agent/tool-goal'
  config:
    blockedAfterConsecutiveRounds: 3
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `blockedAfterConsecutiveRounds` | `number` | `3` | 自主轮次中允许 `update_goal` 执行 `action: 'blocked'` 前须达到的最小正安全整数轮次阈值 |

`Config`、工具 schema 与 `apply()` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明执行期权限校验与收尾上下文注入机制；配置方法见[使用本包](#use-this-package)。

### 设计概念

`apply(ctx, config)` 向 `ctx.systemPrompt` 注册 `tool:goal` 段落（按 `TOOL_GOAL` 顺序排列并附带卸载退场提示）及三个工具（`get_goal`、`create_goal`、`update_goal`）。`goalToolExecution()` 校验 `exec.agent` 在 `ctx.agents` 中存活、处于 `running` 状态、等于 `ctx.agents.currentInitiator()` 且拥有开放的 `turnBoundaryOf(agent.session)`。`requireDirectHuman()` 检查当前开放轮次事件中是否包含根会话的直达人工 `user/message`（`source.kind === 'user'`），据此拒绝 subagent 会话与自主轮次调用 `create_goal`、`edit`、`pause` 与 `resume`（`update_goal` 还会额外禁止模型恢复 `paused` 目标，必须由用户亲自恢复）。`completionAuthority()` 允许直接人工轮次或匹配的 `goal/round` 轮次执行 `complete` 与 `blocked`，并在自主轮次申报 `blocked` 时强制检查 `blockedAfterConsecutiveRounds`，随后通过 `exec.deferContext()` 注入 `renderWrapupContext()` 生成的指令，提示模型在结束前向用户给出有据可查的收尾回复。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`tool:goal` 提示词段落与工具注册 |
| [`src/authority.ts`](src/authority.ts) | `goalToolExecution()`、`requireDirectHuman()` 与 `completionAuthority()` |
| [`src/wrapup.ts`](src/wrapup.ts) | 生成 `<goal_complete>` 与 `<goal_blocked>` 收尾指令的 `renderWrapupContext()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/goal/`](../README.zh.md) — 同会话目标体系总览。
- [`@game-agent/goal`](../goal/README.zh.md) — 底层 `ctx.goals` 状态机与比较并交换服务。
- [`@game-agent/goal-round-driver`](../goal-round-driver/README.zh.md) — 满足 `completionAuthority` 的自动延续轮次驱动器。
- [`@game-agent/command-goal`](../command-goal/README.zh.md) — 面向人工用户的 `/goal` 命令插件。

-----

<a id="model-experience"></a>
## 模型体验

### `get_goal`、`create_goal`、`update_goal` 与 `tool:goal`

#### 模型看到什么

模型会看到 `tool:goal` 系统提示词指引（包含 `blockedAfterConsecutiveRounds` 阈值与恢复/完成规则）、`get_goal`/`create_goal`/`update_goal` 的 JSON Schema、紧凑的 JSON 工具返回结果（`{ goal: null }` 或 `{ goal: { id, revision, objective, phase, roundsStarted, maxGoalRounds, blockedReason? }, activation }`），以及自主轮次结束时注入的 `<goal_complete>` 或 `<goal_blocked>` 收尾上下文。

#### Token 影响

向提示词前缀增加三个轻量级 JSON 工具 schema 与一段简短的 `tool:goal` 指导文本；调用时产生紧凑 JSON 结果，自主轮次终态结束时追加一段 `<goal_complete>` 或 `<goal_blocked>` 指令块。

#### KV Cache 影响

只要插件保持挂载，工具定义与 `tool:goal` 段落便会稳定留在系统提示词前缀中，可在多轮间持续复用 KV Cache，直至工具集变更或卸载。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制对目标变更施加了严格的执行期权限边界：

- **模型不得恢复已暂停的目标**：对 `phase === 'paused'` 的目标调用 `update_goal`（`action: 'resume'`）会以 `GOAL_TOOL_RESUME_PAUSED` 拒绝，须由人工通过 `/goal resume` 或界面操作恢复。
- **不向模型提供清除工具**：模型可执行 `edit`、`pause`、`complete` 或 `blocked`，而清空目标槽位仅限宿主或人工通过 `GoalService.clear` 或 `/goal clear` 完成。
- **subagent 会话禁止变更目标**：`requireDirectHuman` 会拒绝 `session.header.origin === 'subagent'`，且 `completionAuthority` 会拒绝非匹配目标轮次的调用。
- **`blocked` 受最小轮次阈值约束**：在自主延续轮次中，只有当 `roundsStarted >= blockedAfterConsecutiveRounds` 时才允许将目标标记为 `blocked`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
