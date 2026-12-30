---
description: 为 game-agent 运行时提供应用宿主服务以及带故障退避的单飞智能体调度器。
kind: package-reference
---

# @game-agent/app

[English](README.md) | 中文

## 概述

使用 `GameAgentHost`（`ctx.gameAgents`）可在一个 Node.js 进程内运行多个 NPC。各 NPC 共享一个 `ProposalHost`，分别拥有独立的 `Agent`、`Session` 和 `AgentScheduler`。调度器在收到唤醒请求、到达行为树（behavior tree）指定的时间或心跳到期时推进各自的 `AgentRuntime`，出错后执行退避。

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

### 安装与挂载

由于 `GameAgentHostConfig` 需要运行时 `Clock` 实例（以及可选的 `TimerPort`），请通过代码显式调用 `ctx.plugin(...)` 配合 `createAppContext()` 挂载 `GameAgentHost`，而非在标量 YAML 配置中声明：

```ts
import { createAppContext, GameAgentHost } from '@game-agent/app'

const ctx = createAppContext()
ctx.plugin(GameAgentHost, {
  clock: { now: () => Date.now() },
})
```

### 配置

`GameAgentHostConfig` 用于配置时钟、定时器端口、心跳间隔与故障退避上下限：

| 选项 | 类型 | 默认值 | 用途 |
|---|---|---|---|
| `clock` | `Clock` | 必填 | 传入 `AgentScheduler` 以计算 `wakeAt` 剩余等待时间的时钟接口 |
| `timers` | `TimerPort` | Node `setTimeout` / `clearTimeout` | 调度延时 tick 与故障退避等待的定时器实现 |
| `heartbeatMs` | `number` | `60000` | Agent 未指定更早 `wakeAt` 时的最大周期调度间隔 |
| `initialBackoffMs` | `number` | `1000` | `step()` 失败后的初始重试退避延迟 |
| `maxBackoffMs` | `number` | `300000` | 连续步进失败时的指数退避延迟上限 |
| `processGeneration` | `MonotonicGenerationSource` | 进程内 source | 复用稳定 `ownerId` 时为 owner-fenced 资源获取提供代际号源 |

### 公共 API

`ctx.gameAgents` 暴露 `GameAgentHost`（`Service` 键 `'gameAgents'`）以及可单独复用的调度原语：

| 符号 | 职责 | 源码 |
|---|---|---|
| `createAppContext()` | 创建用于应用托管的全新 kernel `Context` 实例 | [index.ts](src/index.ts) |
| `GameAgentHost` | 按 ID 管理游戏运行时（`spawn`、`applyFleet`、`takeover`、`wake`、`get`、`list`、`stop`、`stopAll`） | [host.ts](src/host.ts) |
| `AgentScheduler` | 单飞步进循环，协调 `wake()`、心跳定时器、`wakeAt` 截止时间与指数故障退避 | [scheduler.ts](src/scheduler.ts) |
| `TimerPort`、`SchedulableAgent`、`SchedulerOptions`、`GameAgentHostConfig` | 时钟、定时器与可调度 agent 实例的结构契约 | [scheduler.ts](src/scheduler.ts) |

托管账号启动时及每次相关变更后，调用 `await ctx.gameAgents.applyFleet(fleet.control(agentId), options)`。提供已认证的传输连接、匹配的 `agentId` 和 `account` 引用，以及除行为树与档案外的运行时选项。[集群档案](../../fleet/fleet/README.zh.md)提供包含作息的行为树、人格与消费限额。部署侧另设上限时必须使用相同币种，每日和累计限额分别取较低值。

人工接管前应等待返回 `FleetAcknowledgement`，核实账号、修订号、目标状态、行为树版本、接管租约和实际连接状态。暂停、接管或释放账号时，宿主撤销派发权限，等待调度器和已发送的指令处理完毕，再断开连接。`takeover(agentId)` 只有在外部操作者令牌和集群修订号都有效时才返回当前隔离租约。恢复自动控制时，宿主重新连接并读取游戏状态。已被新授权替代的切换请求会失败。只有 `applyFleet` 能重新启动托管中的 ID。

宿主每次启动只授权一个运行时实例。调用 `stop`、`stopAll` 或替换实例时，旧实例立即失去权限。即使宿主复用同一份集群授权，保留的旧引用也无法重连或派发。启动完成后，请通过 `get` 获取新实例。

外部接管使用独立的 `FleetRuntimeOptions.takeoverTransport`，运维指令不会复用 NPC 运行时连接。`applyFleet` 确认 `takeover` 后，可用返回的 `ExternalTakeoverLease` 调用 `listTakeoverActions` 与 `sendTakeover`。`takeoverStore` 会持久化 pending、accepted 和 uncertain 命令记录。恢复逻辑只会在租约一致且传输支持幂等时重试 pending 命令；若传输支持状态查询，则会查询 accepted 命令；接管通道即使空闲也会续租 owner 和资源预留。协调器支持 transfer 时，恢复的预留会先转移给当前 owner 再结算。命令或资源预留处于 uncertain 时会拒绝交还控制权，非 stale 的 owner 释放失败会保留本地状态供后续生命周期重试。

-----

<a id="understand-the-implementation"></a>

## 理解实现

<details>
<summary>架构与源码映射</summary>

### 设计理念

`AgentScheduler` 通过状态互斥避免重入：`step()` 正在异步执行期间多次触发的 `wake()` 会合并为单个 `rerun` 标记，而不会并发执行步进。当 `step()` 抛出异常时，调度器若检测到追踪接口则记录 `category: 'fault', name: 'step.failed'` 诊断事件，随后将退避时间翻倍直至 `maxBackoffMs` 并清除退避期间积压的 `rerun` 标记，防止失败循环忙等空转。插件在 `dispose`（资源释放）阶段会调用 `stopAll()` 清理所有注册的调度器。

### 源码映射

| 文件 | 职责 |
|---|---|
| [index.ts](src/index.ts) | 定义 `createAppContext()` 并重导出宿主与调度器相关符号 |
| [host.ts](src/host.ts) | 实现 `GameAgentHost`（`ctx.gameAgents`），管理活跃 agent 映射表与释放清理 |
| [scheduler.ts](src/scheduler.ts) | 实现 `AgentScheduler` 单飞步进循环、`wakeAt` 对齐调度与指数退避 |

</details>

-----

<a id="further-exploration"></a>

## 延伸阅读

- [`@game-agent/app-boot`](../app-boot/README.zh.md)：驱动应用启动的进程引导与 profile 组合库。
- [`@game-agent/agent-runtime`](../../core/agent-runtime/README.zh.md) — 各调度器驱动的游戏生命周期与行为树。
- [核心子系统](../../../docs/subsystems/core.zh.md)：运行时生命周期与行为树（behavior tree）步进模型。

-----

<a id="model-experience"></a>

## 模型体验

无：`@game-agent/app` 仅管理进程级的 agent 托管与调度周期，不向模型添加任何系统提示词段、工具或轮次上下文。

#### KV Cache 影响

本包不引入提示词文本或模型模式定义，因此对 KV Cache 复用没有影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`GameAgentHost` 聚焦单进程内的 agent 生命周期协调，跨进程分片或状态恢复由外层编排器负责。

- 宿主在单个进程内协调控制权。受托管的运行时默认共享内存检查点存储。跨进程重启时需提供持久化的 `checkpoint`。默认 `processGeneration` 只保证一个进程内单调。需要持久化跨主机 generation 时，部署方应注入由协调服务支持的 source。部署方负责协调跨宿主的账号归属，并将文件修订传递给各宿主。接管传输和命令账本必须能够从运维通道独立访问。
- dispatch fence 会随命令传递到游戏传输层，游戏服务仍必须用自身的 compare-and-set 状态校验 owner epoch 与隔离令牌。
- 当 `step()` 出错进入退避状态后，期间收到的 `rerun` 唤醒信号不会提前打断当前退避等待，必须等待退避定时器触发并成功执行。
- 应用统一管理智能体注册表。启动 NPC 后，`ctx.gameAgents.get(id)?.agent` 与 `ctx.agents.get(id)` 返回同一个对象。插件释放时会等待 `stopAll()` 完成。

<a id="dev-note"></a>

### 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
