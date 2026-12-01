---
description: 为 game-agent 运行时提供应用宿主服务以及带故障退避的单飞智能体调度器。
kind: package-reference
---

# @game-agent/app

[English](README.md) | 中文

## 概述

`@game-agent/app` 提供 `createAppContext()`、`AgentScheduler` 与 `GameAgentHost`（`ctx.gameAgents`），用于在 Node.js 进程中托管运行的 agent（智能体）。每个被托管的 agent 拥有独立的单飞调度器：在收到 `wake()` 时立即步进，按 `heartbeatMs` 或 agent 返回的 `wakeAt` 对齐周期调度，在 `step()` 抛出未捕获错误时执行指数退避，并在插件释放时平稳停止所有实例。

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

### 公共 API

`ctx.gameAgents` 暴露 `GameAgentHost`（`Service` 键 `'gameAgents'`）以及可单独复用的调度原语：

| 符号 | 职责 | 源码 |
|---|---|---|
| `createAppContext()` | 创建用于应用托管的全新 Cordis `Context` 实例 | [index.ts](src/index.ts) |
| `GameAgentHost` | 按 ID 追踪已启动 agent 的宿主服务（`spawn`、`get`、`list`、`wake`、`stop`、`stopAll`、`wakeAll`） | [host.ts](src/host.ts) |
| `AgentScheduler` | 单飞步进循环，协调 `wake()`、心跳定时器、`wakeAt` 截止时间与指数故障退避 | [scheduler.ts](src/scheduler.ts) |
| `TimerPort`、`SchedulableAgent`、`SchedulerOptions`、`GameAgentHostConfig` | 时钟、定时器与可调度 agent 实例的结构契约 | [scheduler.ts](src/scheduler.ts) |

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
- [`@game-agent/agent`](../../core/agent/README.zh.md)：由调度器推动步进的核心 agent 循环与运行时契约。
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

- 仅维护进程内纯内存 agent 注册表；同一宿主中 `spawn()` 会拒绝重复的 `agentId`，且不提供跨进程协同或重启状态恢复。
- 当 `step()` 出错进入退避状态后，期间收到的 `rerun` 唤醒信号不会提前打断当前退避等待，必须等待退避定时器触发并成功执行。
- 插件卸载时调用 `void this.stopAll()`，不会在宿主上下文中阻塞等待较慢的异步清理逻辑完成。

<a id="dev-note"></a>

### 开发备注

<details>
<summary>开发者说明</summary>

无。

</details>
