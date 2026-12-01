---
description: "无头单 agent 游戏运行时库（@game-agent/agent-runtime）：串联 TransportAdapter、入站/出站网关、EventInbox、IntentLedger、TreeRunner 与 DecisionEngine。"
kind: "package-library"
---

# @game-agent/agent-runtime

[English](README.md) | 中文

## 概述

`@game-agent/agent-runtime` 实现 `AgentRuntime`，即 **game-agent** 的纯认知层无头游戏客户端（headless game client）运行时。它通过 `IngressGateway` 与 `EgressGateway` 接入注入的 `TransportAdapter`（传输适配器），将裁剪后的观测（observation）镜像至 `TreeRunner` 黑板（blackboard），在 `IntentLedger` 中对账超期或 `in-doubt`（状态存疑）意图，推进规则行为树（behavior tree）并派发有界 `DecisionEngine` 决策。在组装确定性模拟或真实游戏客户端而又不耦合 Node I/O 时选用本库。它不提供微内核插件接口，所有端口（`Clock`、`Rng`、`IdSource`、`TransportAdapter`、`DecisionEngine`、`TraceSink`）均由宿主组合注入。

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

### 适用场景

当启动器（`@game-agent/app-boot`）、模拟运行器或测试套件需要在确定性可见性与配额策略下对 `TransportAdapter` 驱动 `TreeDefinition` 时，使用 `@game-agent/agent-runtime`。由于本包属于认知包（cognition package）且不包含插件注册接口，调用方直接构造并推进 `AgentRuntime`。

### 入口点

传入 `AgentRuntimeOptions` 构造 `AgentRuntime`，依次调用 `start()`、`step()` 与 `settle()`。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/runtime.ts`](src/runtime.ts)。

```ts
import { AgentRuntime } from '@game-agent/agent-runtime'

const runtime = new AgentRuntime(options)
await runtime.start()
const step = await runtime.step()
await runtime.settle()
await runtime.stop()
```

`step()` 返回 `{ status: 'success' | 'failure' | 'running', wakeAt? }`，`status()` 则返回涵盖连接状态、未决意图数、收件箱计数、决策次数与累计 token 用量的 `AgentStatus` 快照。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `AgentRuntime` 如何协调网关、行为树与决策引擎；公共用法见[使用本包](#use-this-package)。

### 设计概念

`AgentRuntime` 内部持有 `IntentLedger`（默认 `graceMs` 为 `30_000`、`graceRatio` 为 `0.2`、`defaultSettleMs` 为 `600_000`）、`EventInbox`（默认 `capacity: 1_000`、`dedupeWindow: 5_000`）、`IngressGateway`、`EgressGateway` 与 `TreeRunner`。`start()` 时连接传输层、将动作目录加载至 `EgressGateway`、订阅原始事件（有新事件入箱时触发唤醒回调）并获取首份裁剪后 `Observation`。每次 `step()` 依次在存在 `transport.poll` 时拉取事件、通过 `transport.queryCommand` 对账超期意图、按需刷新 `Observation` 并将 `<view>.<field>` 同步到 `runner.blackboard`，最后推进 `runner.tick()`。动作与决策句柄在 `inflight` 集合中异步运行，并由 `TreeRunner` 轮询 `handleStatus()` 获取结果。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出 `AgentRuntime`、`AgentRuntimeOptions`、`StepResult` 与 `AgentStatus` |
| [`src/runtime.ts`](src/runtime.ts) | `AgentRuntime` 生命周期（`start`、`step`、`settle`、`stop`、`replaceTree`、`status`）与 `TreeHost` 桥接 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 核心编排与循环包分组总览。
- [核心编排子系统](../../../docs/subsystems/core.zh.md) — `AgentRuntime.step` 架构及关联包分工。
- [`@game-agent/decision`](../decision/README.zh.md) — 行为树 `decision` 叶子节点调用的有界 AI 决策引擎。
- [`@game-agent/gateway`](../../protocol/gateway/README.zh.md) — 执行可见性裁剪与配额检查的单一入站/出站网关。
- [`@game-agent/behavior-tree`](../../behavior/behavior-tree/README.zh.md) — 由 `AgentRuntime` 驱动的 `TreeRunner` 与 `TreeHost` 约定。

-----

<a id="model-experience"></a>
## 模型体验

通过 `@game-agent/decision` 与 `@game-agent/gateway` 间接影响：`AgentRuntime` 自身不直接拼装提示词，而是将裁剪后的 `Observation` 快照、近期 `EventInbox` 事件（受 `recentEventLimit` 限制）与 `EgressGateway.actions()` 目录传给 `DecisionEngine.decide()`。

#### KV Cache 影响

无直接影响；`AgentRuntime` 将提示词组装与工具排序委托给 `DecisionEngine` 与 `EgressGateway`，自身黑板与句柄状态不直接进入模型上下文。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制旨在保障认知隔离与指令安全边界：

- **禁止直接执行 Node I/O**：`pnpm check:boundaries` 禁止 `@game-agent/agent-runtime` 引入文件系统、网络或子进程模块，所有外部交互必须经注入端口完成。
- **`in-doubt` 意图不自动重试**：`transport.send` 抛错的指令会将其行为树句柄标记为 `failed`，并在 `IntentLedger` 中保持未决状态等待对账（reconciliation）。
- **`decision` 节点依赖显式注入 `DecisionEngine`**：若未传入 `options.decision`，任何行为树 `decision` 叶子节点都会立即失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
