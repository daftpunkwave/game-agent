---
description: "面向模型的子智能体协同控制工具（send_message、list_agents、wait_agent 与可选 interrupt_agent）。"
kind: "package-reference"
---

# @game-agent/tool-subagent-control

[English](README.md) | 中文

## 概述

`@game-agent/tool-subagent-control` 基于 [`ctx.subagents`](../subagent/README.zh.md)（`inject = ['tools', 'subagents', 'agents', 'systemPrompt']`）注册面向模型的交互控制工具，包括向子智能体投递消息的 `send_message`、发现整棵子代理树的 `list_agents`（`src/list-agents.ts`）、等待消息唤醒的 `wait_agent`（`src/wait-agent.ts`），以及受 `Config.interrupt`（默认 `true`）开关控制的 `interrupt_agent`。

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

当模型需要配合 `@game-agent/tool-subagent` 对长程运行或可续跑的子智能体执行跨轮沟通、状态列举、等待与中断操作时，挂载 `@game-agent/tool-subagent-control`。若希望向模型隐藏中断权，将 `interrupt` 设为 `false` 即可（宿主机服务 API 仍保持可用）。

### 最小配置

`@game-agent/tool-subagent-control`（`name = 'tool-subagent-control'`）在 [`src/index.ts`](src/index.ts) 中提供开关字段 `interrupt`（默认 `true`）：

```yaml
- id: tool-subagent-control
  name: '@game-agent/tool-subagent-control'
  config:
    interrupt: true
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `interrupt` | `true` | 是否向 `ctx.tools` 注册 `interrupt_agent` 工具（设为 `false` 则不暴露给模型） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

本包只承担参数校验与工具描述包装，子会话驻留、冷恢复唤醒、收件箱等待及中断鉴权均下沉至 `@game-agent/subagent`（`ctx.subagents`）。`list_agents` 通过 `registerListAgents` 遍览持久目录，`wait_agent` 借助 `registerWaitAgent` 高效挂起等待，`send_message` 直接调用 `ctx.subagents.sendMessage`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'tool-subagent-control'`）、`Config`、`send_message` 与条件注册的 `interrupt_agent` |
| [`src/list-agents.ts`](src/list-agents.ts) | `registerListAgents` 发现调用方所属子树成员 |
| [`src/wait-agent.ts`](src/wait-agent.ts) | `registerWaitAgent` 收件箱消息等待工具 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`subagent/`](../README.zh.md) — Subagent 提供方与控制工具包组概览。
- [`@game-agent/subagent`](../subagent/README.zh.md) — 负责子生命期路由、冷恢复与中断授权的底层 seam。
- [`@game-agent/tool-subagent`](../tool-subagent/README.zh.md) — 用于创建新子任务的配套委派工具。

-----

<a id="model-experience"></a>
## 模型体验

### 子智能体控制工具集（`send_message`、`list_agents`、`wait_agent`、`interrupt_agent`）

#### 模型看到什么

模型在 `ctx.tools` 中看到 `send_message`、`list_agents`、`wait_agent` 以及（`interrupt: true` 时的）`interrupt_agent`，调用后收到投递回执、后代列表或唤醒状态 JSON 结果。

#### Token 影响

向工具目录增加三至四个紧凑工具定义（合计约 350-450 token），以及每次协同控制返还的简明结构化结果。

#### KV Cache 影响

所注册的工具集合在插件挂载时即由 `interrupt` 决定并保持固定，多轮监管过程中不会引致工具表前缀缓存抖动。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

控制权限受严格的父子树边界约束：

- 仅允许查询、通信或中断隶属于当前调用方自身委派树的子智能体，隔离其余无关会话。
- 运行时必须同时挂载 `tools`、`subagents`、`agents` 与 `systemPrompt`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
