---
description: "进程内 spawn 子智能体提供方：在同内核上为委派任务启动全新独立会话的子 agent。"
kind: "package-reference"
---

# @game-agent/subagent-spawn-in-process

[English](README.md) | 中文

## 概述

`@game-agent/subagent-spawn-in-process` 向 [`ctx.subagents`](../subagent/README.zh.md)（`inject = ['subagents']`）注册进程内 `spawn` 类型 `SubagentProvider`。每个子智能体在同一微内核上以独立会话、独立系统提示词与可选预设配置启动全新 `Agent`（支持 `prepareContinuable`），让委派子任务在干净上下文中隔离执行。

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

### 何时选择

当委派任务需要干净的上下文窗口或独立 agent（智能体）预设时（配合 `@game-agent/tool-subagent`），选用 `@game-agent/subagent-spawn-in-process` 作为默认后端。若任务必须继承父会话历史记录，请改用 `@game-agent/subagent-fork-in-process`。

### 最小配置

`@game-agent/subagent-spawn-in-process` 在 [`src/index.ts`](src/index.ts) 中默认以 `providerName: 'spawn'` 注册：

```yaml
- id: subagent-spawn-in-process
  name: '@game-agent/subagent-spawn-in-process'
  config:
    providerName: spawn
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `providerName` | `'spawn'` | 向 `ctx.subagents` 注册的提供方名称 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`apply` 校验配置并在 `ctx.effect` 作用域中绑定注册该提供方。收到委派请求后，后端通过 `ctx.agents` 创建全新独立会话、组合继承的父策略或指定的 agent 预设（由 `@game-agent/subagent` 提供），并通过 `prepareContinuable` 支持后续跨轮消息交互。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'subagent-spawn-in-process'`）、`Config`（`providerName`）与 `spawn` 注册 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`subagent/`](../README.zh.md) — Subagent 提供方与控制工具包组概览。
- [`@game-agent/subagent`](../subagent/README.zh.md) — `ctx.subagents` 服务接口与生命周期管理器。
- [`@game-agent/subagent-fork-in-process`](../subagent-fork-in-process/README.zh.md) — 基于父会话前缀派生分叉子智能体的同族后端。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；`spawn` 派生的子智能体拥有全新精简的任务上下文而非整段父会话历史，从而降低子运行 token 开销并将结构化结论交回父会话；本包自身不增加提示词或工具。

#### KV Cache 影响

每个 `spawn` 子智能体拥有彼此独立的系统前缀与历史轨迹，创建与执行子任务不会破坏父 agent 自身的 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

进程内运行模式与宿主进程共用生命周期及内核注册表：

- 子智能体运行在父 Node.js 进程内，宿主机停机时活跃子运行一并终止。
- 运行时依赖挂载 `@game-agent/subagent`（`ctx.subagents`）与 `@game-agent/agent`（`ctx.agents`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
