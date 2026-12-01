---
description: "防竞态同会话目标轮次驱动器（goal-round-driver）：在 agent 完全停稳时基于 ctx.goals 自动推进目标延续轮次。"
kind: "package-reference"
---

# @game-agent/goal-round-driver

[English](README.md) | 中文

## 概述

`@game-agent/goal-round-driver` 是一个 Kernel 插件（`name = 'goal-round-driver'`），为 `@game-agent/goal` 中处于 `armed` 状态的活跃目标自动驱动同会话延续轮次。它监听 agent、会话与目标的生命周期事件，在 agent 空闲且无竞争入队输入时刷新会话持久化检查点，并至多提交一条下一轮 `<goal_round>` 延续提示词。当自主目标需要在当前轮次结束后自动推进下一轮而无需人工跟进时，选用本包。竞争性人工输入、目标变更、取消操作或持久化刷新失败都会自动拦截或解除过期轮次的激活态。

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

在 `@game-agent/agent`、`@game-agent/goal` 与 `@game-agent/session` 之后挂载 `@game-agent/goal-round-driver`，即可为已激活目标启用自动延续轮次。

### 适用场景

当 `active` 且 `armed` 的目标需要在当前轮次结束后自动调度下一轮执行时，选用 `@game-agent/goal-round-driver`。若目标仅用于被动记录状态以供人工命令或外部编排消费，则无需挂载本插件。

### 最小配置

在 Kernel YAML 中挂载本插件（无 `Config` 配置项）：

```yaml
- id: goal-round-driver
  name: '@game-agent/goal-round-driver'
```

`name`、`inject` 与 `apply()` 实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明轮次入队串行化与竞态防护机制；使用方式见[使用本包](#use-this-package)。

### 设计概念

驱动器为每个存活 `Agent` 维护单并发 `DriverState`，跟踪当前预留的 `RoundAttempt`（包含 `goalId`、`revision`、`round`、`messageId`、`content` 与阶段 `'queued' | 'claimed' | 'admitted'`）。当 `agent.status === 'idle'` 且收件箱中无竞争输入时，`drive()` 先执行 `ctx.sessions.flush(agent.session)`，随后复核目标仍处于 `active`、`armed` 且 `roundsStarted < maxGoalRounds`，并通过 `agent.followup()` 提交 `renderGoalRoundPrompt(goal, round)`（`source` 为 `{ kind: 'goal', goalId, revision, round }`）。`agent/pre-step` 钩子在进入步骤前校验 `validReservation()` 并设置 `startsRequestSeries: true`；若预约已过期（stale），则拒绝该步并将一同认领的非目标消息还原回 `agent.inbox.nextStep`。插件卸载时，驱动器会解除所有存活 agent 的激活态，以 `{ kind: 'parent' }` 取消运行中的轮次并等待完全停稳。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject = ['agents', 'goals', 'sessions']`、`apply()`、竞态防护与停机清理 |
| [`src/prompt.ts`](src/prompt.ts) | 格式化 `<goal_round>` 指令块的 `renderGoalRoundPrompt()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/goal/`](../README.zh.md) — 同会话目标体系总览。
- [`@game-agent/goal`](../goal/README.zh.md) — `ctx.goals` 领域状态与 `armed`/`disarmed` 生命周期。
- [`@game-agent/tool-goal`](../tool-goal/README.zh.md) — 自动轮次中模型用来完成或阻塞目标的工具。
- [`@game-agent/agent`](../../core/agent/README.zh.md) — 驱动器依赖的 `agent/pre-step`、`agent/turn-end` 与收件箱原语。

-----

<a id="model-experience"></a>
## 模型体验

### `<goal_round>` 延续提示词

#### 模型看到什么

每轮自动延续开始时，驱动器提交一条由 `renderGoalRoundPrompt()` 生成的 `<goal_round>...</goal_round>` 用户消息，其中包含 JSON 序列化的 `Objective`、当前轮次 `Round: N/maxGoalRounds`，以及核查工作区与会话状态、在标记完成前收集证据或在仍有工作时保持目标活跃的指令。

#### Token 影响

每轮自主延续新增一条紧凑的用户消息（目标文本加固定指令），并在 `agent/pre-step` 决策上设置 `startsRequestSeries: true` 以明确界定请求序列边界。

#### KV Cache 影响

每轮自动延续仅在会话记录末尾追加一条新的 `user/message`，连续轮次间能够复用先前的系统提示词与历史轮次 KV Cache 前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了驱动器默认拒绝（fail-closed）的竞态防护与单并发调度边界：

- **预留轮次前必须完成 `ctx.sessions.flush()`**：若持久化检查点抛错或拒绝，驱动器将记录告警、解除目标激活态并放弃调度下一轮。
- **步前拦截会阻塞目标**：若下游 `agent/pre-step` 钩子对合法目标轮次返回 `{ kind: 'reject' }`，驱动器会将目标置为 `blocked`，错误码为 `prompt-rejected`。
- **单 agent 单并发调度**：当已有轮次处于 `queued`、`claimed`、`admitted` 或收件箱中存在竞争性非目标消息时，驱动器不会调度下一轮。
- **加载与卸载时自动解除所有存活 agent 激活态**：挂载插件时会 disarm 既有存活 agent，卸载时会 disarm 全部 agent 并以 `{ kind: 'parent' }` 取消运行中的目标轮次。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
