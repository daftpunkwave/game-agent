---
description: "进程内 fork 子智能体提供方：以父会话日志前缀为起点派生独立运行的子 agent。"
kind: "package-reference"
---

# @game-agent/subagent-fork-in-process

[English](README.md) | 中文

## 概述

`@game-agent/subagent-fork-in-process` 向 [`ctx.subagents`](../subagent/README.zh.md)（`inject = ['subagents']`）注册进程内 `fork` 类型 `SubagentProvider`。每个子智能体在同一内核运行时内创建，以父 agent（智能体）会话日志的某一前缀为分叉起点（`prepareContinuable`），天然继承上下文同时拥有独立隔离的后续对话日志。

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

当委派给子智能体的任务需要直接继承父会话此前积累的全部历史上下文（如并行对比探索分支）时，选用 `@game-agent/subagent-fork-in-process`。若希望子任务以干净上下文从零开始，则应使用 `@game-agent/subagent-spawn-in-process`。

### 最小配置

`@game-agent/subagent-fork-in-process` 在 [`src/index.ts`](src/index.ts) 中默认以 `providerName: 'fork'` 注册：

```yaml
- id: subagent-fork-in-process
  name: '@game-agent/subagent-fork-in-process'
  config:
    providerName: fork
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `providerName` | `'fork'` | 向 `ctx.subagents` 注册的提供方名称 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`apply` 校验配置并在 `ctx.effect` 作用域内注册该提供方。执行分叉委派时，通过 `ctx.agents` 基于父会话日志创建分叉起点并应用 `@game-agent/subagent` 定义的子策略继承规则（含 `prepareContinuable` 续跑支撑）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'subagent-fork-in-process'`）、`Config`（`providerName`）与 `fork` 提供方注册 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`subagent/`](../README.zh.md) — Subagent 提供方与控制工具包组概览。
- [`@game-agent/subagent`](../subagent/README.zh.md) — 管理激活额度、深度限制与目录的 `ctx.subagents` 服务。
- [`@game-agent/subagent-spawn-in-process`](../subagent-spawn-in-process/README.zh.md) — 以全新空白会话创建子任务的同族提供方。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；分叉后的子智能体保留完整父对话前缀，无需在工具提示词中重新概述上下文背景，本包自身不直接向模型注入任何提示词段或工具。

#### KV Cache 影响

当父子智能体沿用相同模型路由与工具定义时，分叉子智能体起始前缀与父轮次完全字节对齐，可在分支探索中高效复用 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

进程内分叉模式受限于父进程生命周期与内核依赖：

- 子智能体与父 agent 在同一 Node.js 进程内运行，宿主退出时所有活跃子运行同步终止。
- 依赖 `@game-agent/subagent`、`@game-agent/agent` 与支持分叉起点的 `@game-agent/session` 共同挂载。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
