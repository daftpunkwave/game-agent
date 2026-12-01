---
description: "抽象 subagent 能力 seam（ctx.subagents），统一管理子后端注册、递归深度配额、结构化输出捕获与持久目录。"
kind: "package-reference"
---

# @game-agent/subagent

[English](README.md) | 中文

## 概述

`@game-agent/subagent` 提供 `SubagentRuntime`（`ctx.subagents`）能力 seam，将面向模型的委派工具（`@game-agent/tool-subagent`）与具体子执行后端（`spawn`、`fork` 或进程外后端）解耦。该服务强制校验活跃数量（`maxActiveSubagents`，默认 `8`）与递归深度配额（`maxDepth`，默认 `1`），维护持久化子描述与目录投影、捕获结构化输出，并派发作用域隔离的 `subagent/start` 与 `subagent/end` 事件。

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

每当组合配置需要将任务委派给子智能体（`subagent-spawn-in-process`、`subagent-fork-in-process`）、在父会话中持久化子记录或通过 `@game-agent/tool-subagent-control` 控制可续跑子代理树时，选用 `@game-agent/subagent`。

### 最小配置

`@game-agent/subagent` 声明 `inject = ['workingDirectory', 'sessionProjections']`，同时通过 `./client`、`./typert` 与 `./remote` 暴露类型和远程控制方法，配置位于 [`src/index.ts`](src/index.ts)：

```yaml
- id: subagent
  name: '@game-agent/subagent'
  config:
    maxActiveSubagents: 8
    maxDepth: 1
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `maxActiveSubagents` | `8` | 共享父链接的活跃并发子智能体最大数量（易变配置） |
| `maxDepth` | `1` | 工具未单独指定时的默认递归委派深度上限（易变配置） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`SubagentManager`（`manager.ts`）通过每子智能体串行锁协调启动、消息投递、冷恢复与清理停机，并用 `ActivationPool` 管理容量配额。持久化的 `subagent/descriptor` 与 `subagent/catalog` 会话事件（`descriptor.ts`、`catalog.ts`）令后代列举（`listDescendants`）、工作区归档级联终止（`archive-admission.ts`）和最终结果提取（`finalAssistantOutput`）均可跨进程重启恢复；配置结构化模式时 `structured.ts` 会在子作用域中自动注册 `STRUCTURED_OUTPUT_TOOL`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SubagentRuntime`（`ctx.subagents`）、`Config`、作用域 `subagent/*` 事件与远程方法 |
| [`src/manager.ts`](src/manager.ts) | 管理启动、冷恢复、串行锁与激活生命周期的 `SubagentManager` |
| [`src/child-agent.ts`](src/child-agent.ts) | 委派深度核算、策略继承覆盖与子 `AgentOptions` 解析 |
| [`src/catalog.ts`](src/catalog.ts) 与 [`src/descriptor.ts`](src/descriptor.ts) | 父级目录投影与对模型隐藏的子描述事件投影 |
| [`src/structured.ts`](src/structured.ts) | 子作用域结构化输出收集工具与终结校验守卫 |
| [`src/continuation-messages.ts`](src/continuation-messages.ts) | 子运行结束时向父/子投递的结算指引消息 |
| [`src/out-of-process.ts`](src/out-of-process.ts) | 进程外子后端时限校验与结算辅助原语 |
| [`src/control.ts`](src/control.ts) 与 [`src/control-types.ts`](src/control-types.ts) | 远程唤醒/中断校验及浏览器安全的 `./client` 类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`subagent/`](../README.zh.md) — Subagent 提供方与委派工具包组概览。
- [`@game-agent/subagent-spawn-in-process`](../subagent-spawn-in-process/README.zh.md) — 默认的全新会话进程内后端。
- [`@game-agent/tool-subagent`](../tool-subagent/README.zh.md) — 基于 `ctx.subagents` 的模型侧委派工具。

-----

<a id="model-experience"></a>
## 模型体验

### 子智能体结算消息与结构化输出指引（`continuation-messages.ts`、`structured.ts`）

#### 模型看到什么

子任务结束时父会话会在历史中收到结构化结算/结果消息（`createSettlementMessage`、`withResultDeliveryGuidance`），需要结构化输出的子智能体则会在其子作用域内见到 `STRUCTURED_OUTPUT_TOOL` 指令与工具定义。

#### Token 影响

仅在委派开始和结束结算边界向父会话写入精简汇总或结果，不会将子智能体内部推理与工具中间过程直接泄漏进父上下文窗口。

#### KV Cache 影响

内部目录与描述事件对模型隐藏（`descriptor.ts`），仅当实际发生子运行结算并追加用户/工具消息时才扩展父上下文，原有前缀缓存可充分复用。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

委派运行时严格遵守并发容量与深度边界：

- 必须先挂载至少一个 `SubagentProvider`（如 `spawn`、`fork`），否则无法启动子智能体。
- 超出 `maxDepth`（默认 `1`）会触发 `SubagentDepthError`，并发活跃数超出 `maxActiveSubagents`（默认 `8`）的请求会被拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
