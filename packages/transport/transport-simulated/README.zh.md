---
description: "SimulatedGameTransport 库包，在 TransportAdapter 背后提供由注入 Clock 驱动的内存农场模拟环境，用于确定性测试与 CLI 演示。"
kind: "package-library"
---

# @game-agent/transport-simulated

[English](README.md) | 中文

## 概述

`@game-agent/transport-simulated` 基于注入的 `Clock` 以确定性内存农场游戏形式实现 `TransportAdapter`。调用方传入 agent（智能体）标识与升级耗时构造 `SimulatedGameTransport`，执行 `gather`、`upgrade_farm` 与 `say` 动作，并在推进时钟后调用 `advance()` 释放到期的 `farm.upgraded` 结算（settlement）事件。快照故意同时返回玩家可见的 `city` 视图与隐藏的 `intel` 视图，以便测试与演示验证 `VisibilityPolicy` 裁剪效果。本包仅用于测试与模拟，不模拟任何真实游戏。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

使用 `Clock`（例如 `@game-agent/ports` 提供的 `ManualClock`）实例化 `SimulatedGameTransport`，并将其传入 `AgentRuntime` 或网关测试夹具。

### 何时选用

在需要确定性规则层模拟、可见性策略校验或由测试控制时间推进的 CLI（命令行界面）演示中选用本库，无需外部进程或网络 I/O。面向真实游戏的生产部署应改用 `@game-agent/transport-mcp` 或自定义 `TransportAdapter` 实现。

### 调用入口

传入 `SimulatedGameOptions` 创建 `SimulatedGameTransport`，通过 `listActions()` 读取动作、通过 `send()` 发送意图，推进注入的时钟后调用 `advance()` 触发到期 `farm.upgraded` 事件；向 `snapshot()` 或 `send()` 传入未注册的 `agentId` 会抛出 `Error`。

动作目录将采集和聊天标为即时完成。升级农场要求可见的 `city.upgrading` 为 `false`，并占用农场升级互斥组。适配器提供配置的升级时长和预期等级变化。游戏通过 `farm.upgraded` 报告实际结果。

```ts
import { ManualClock } from '@game-agent/ports'
import { SimulatedGameTransport } from '@game-agent/transport-simulated'

const clock = new ManualClock(0)
const transport = new SimulatedGameTransport({
  clock,
  agents: ['farmer-1'],
  upgradeDurationMs: 5000,
})

await transport.connect()
const snap = await transport.snapshot('farmer-1')
```

`SIMULATED_ACTIONS`、初始资源配置与 `inject(event)` 测试注入钩子详见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`SimulatedGameTransport` 完全在内存中依托注入的 `Clock` 维护每个 agent 的资源状态、幂等回执缓存与待结算升级定时器。

### 设计要点

- **能力声明与动作集**：声明 `{ honorsIdempotencyKey: true, deliversEvents: true, canPauseGameTime: true }` 并导出 `SIMULATED_ACTIONS`（`gather`、标记 `consumesResources: true` 的 `upgrade_farm` 以及 `say`）。
- **幂等与结算**：`send()` 按 `intent.idempotencyKey` 缓存回执；`gather` 与 `say` 立即结算（`completed`），`upgrade_farm` 扣除 `50 * farmLevel` 木材并返回 `accepted`，直到 `advance()` 到达 `completeAt`。
- **快照视图与事件注入**：`snapshot()` 同时返回 `city`（`food`、`wood`、`farmLevel`、`upgradeCost`、`upgrading`）与 `intel`（`hiddenThreat`）以验证可见性裁剪（visibility cropping），`inject(event)` 可直接向订阅者推送玩家私聊等脚本化事件。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SimulatedGameTransport`、`SimulatedGameOptions` 与 `SIMULATED_ACTIONS` 实现 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [传输分组总览](../README.zh.md) — 对比已提供的 `TransportAdapter` 实现。
- [传输子系统](../../../docs/subsystems/transport.zh.md) — `McpTransportAdapter` 与 `SimulatedGameTransport` 的协议约定。
- [`@game-agent/ports`](../../util/ports/README.zh.md) — 定义供模拟注入的 `Clock` 与 `ManualClock` 接口。
- [`@game-agent/gateway`](../../protocol/gateway/README.zh.md) — 执行 `VisibilityPolicy` 裁剪以剔除隐藏的 `intel` 视图。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/gateway` 与 `@game-agent/decision` 作用：`SimulatedGameTransport` 输出原始 `city` 与 `intel` 快照视图、`SIMULATED_ACTIONS` 以及 `farm.upgraded` 或注入事件，经 `IngressGateway` 过滤后供规则节点或模型消费。

#### KV Cache 影响

无直接影响；可见性规则会在构建任何 `DecisionEngine` 提示词（prompt）之前剔除 `intel` 等未列入白名单（whitelist）的视图并粗化数值。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 源码验证的当前限制如下：

- 仅实现三个固定动作（`gather`、`upgrade_farm`、`say`）与固定初始资源（`food: 50`、`wood: 60`、`farmLevel: 1`、`hiddenThreat: 7`），并不模拟任何真实游戏机制。
- 已调度的 `farm.upgraded` 结算事件不会随墙上时钟自动触发；调用方必须在推进注入 `Clock` 后显式调用 `advance()`。
- 全部 agent 状态、幂等回执与已结算记录仅保存在内存中，重建传输实例后即重置。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
