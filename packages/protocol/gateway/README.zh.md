---
description: "单一出站网关 EgressGateway 与单一入站网关 IngressGateway，负责动作校验、每日配额、抖动延迟、三段式可见性裁剪与非可信文本标记。"
kind: "package-library"
---

# @game-agent/gateway

[English](README.md) | 中文

## 概述

`@game-agent/gateway` 为每个无头游戏客户端提供单一出站（`EgressGateway`）与单一入站（`IngressGateway`）边界。调用方通过 `EgressGateway.dispatch` 发送所有指令，统一完成参数 schema 校验、每日 `QuotaLimiter` 检查、`IntentLedger` 记账、抖动（jitter）延迟与回执处理；所有原始游戏事件与快照均经 `IngressGateway.accept` 与 `IngressGateway.observe` 完成结算、三段式可见性裁剪（visibility cropping）、玩家文本封装及收件箱存储。传输抛错会将意图记为 `in-doubt`（状态存疑）且不自动重试，未列入白名单的视图与字段默认全部丢弃。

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

### 何时选用

在 agent（智能体）运行时（`@game-agent/agent-runtime`）或模拟测试套件中将 `TransportAdapter` 接入认知层时，必须使用 `@game-agent/gateway`。包外代码不得直接调用 `TransportAdapter.send` 或将未经裁剪的原始负载传给行为树（behavior tree）或 LLM（大语言模型）。本包为纯库包，不提供 kernel（插件内核）插件接口。

### 入口用法

传入注入端口（`Clock`、`Rng`、`IdSource`、`IntentLedger`、`EventInbox`、`TraceSink`、`VisibilityPolicy` 与 `QuotaLimiter`）分别构建 `EgressGateway` 与 `IngressGateway`。完整导出类型与辅助函数见 [`src/index.ts`](src/index.ts)。

```ts
import { EgressGateway, IngressGateway, QuotaLimiter } from '@game-agent/gateway'

const quota = new QuotaLimiter({ dailyTotal: 500, dayOffsetMinutes: 480 }, clock)
const egress = new EgressGateway({ transport, ledger, quota, clock, rng, ids, jitter: { minMs: 300, maxMs: 1200 }, delay, trace })
const ingress = new IngressGateway({ ledger, inbox, policy: visibilityPolicy, trace })

egress.setCatalog(await transport.listActions())
const outcome = await egress.dispatch({ agentId: 'a1', action: 'harvest', args: { plot: 1 }, source: 'tree' })
```

`EgressGateway.dispatch` 返回 `{ kind: 'refused', code }`（`UNKNOWN_ACTION`、`INVALID_ARGS`、`QUOTA_EXHAUSTED` 或 `CANCELLED`）、`{ kind: 'dispatched', entry }`，或在 `transport.send` 抛错时返回 `{ kind: 'in-doubt', entry }`。`IngressGateway.accept` 返回 `{ kind: 'stored', entry, settlement }`，在 `EventInbox` 去重时返回 `{ kind: 'duplicate', settlement }`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`EgressGateway.dispatch` 在触及传输层前按固定顺序执行检查：目录查找、`validateJson` 参数校验、`QuotaLimiter.consume` 配额扣减、`IntentLedger.record` 记账（生成格式为 `${agentId}:${intentId}` 的幂等键 `idempotencyKey`）、基于 `rng.next()` 的随机抖动等待（中止信号触发时取消未发指令）、标记 `sent` 并调用 `transport.send`（抛错时记为 `in-doubt` 而不重发）。`EgressGateway.actions()` 按 UTF-16 码元顺序（`compareCodeUnits`）排序 `ActionSpec`，确保下游提示词中的工具顺序稳定。`IngressGateway.accept` 按固定四阶段执行：先趁原始 `correlationId` 尚在调用 `IntentLedger.settleFromEvent` 完成结算，再经 `cropFields` 执行不可变三段裁剪（第一段默认拒绝点路径白名单、第二段 `bucket`/`bands`/`significant` 数值粗化、第三段 `maxFieldsPerView`/`maxStringLength`/`maxArrayItems` 体积预算），接着通过 `tagPlayerText` 封装玩家发言（`DEFAULT_SCREEN_RULES` 包含 `claims-authority`、`requests-assets`、`requests-commitment`；默认长度上限 `500`），最后写入 `EventInbox` 并生成携带 `CropAudit` 详情的 `TraceRecord`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出网关、配额限制器、非可信文本（untrusted text）封装与可见性裁剪 |
| [`src/egress.ts`](src/egress.ts) | `EgressGateway`、`ProposedCommand`、`RefusalCode`、`DispatchOutcome` 与 `JitterPolicy` |
| [`src/ingress.ts`](src/ingress.ts) | `IngressGateway`、`IngressDependencies`、`IngressOutcome` 与四阶段入站流水线 |
| [`src/visibility.ts`](src/visibility.ts) | `VisibilityPolicy`、`Coarsening`、`VisibilityBudget`、`CropAudit` 及三段式 `cropFields` |
| [`src/untrusted-text.ts`](src/untrusted-text.ts) | `TextScreenRule`、`DEFAULT_SCREEN_RULES` 与 `tagPlayerText`（`UntrustedText` 包装器） |
| [`src/quota.ts`](src/quota.ts) | `QuotaLimiter`、`QuotaPolicy` 与支持 UTC 偏移日界的 `QuotaDecision` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/protocol/`](../README.zh.md) — 边界层四包总览。
- [协议网关子系统](../../../docs/subsystems/protocol.zh.md) — 固定阶段顺序的架构依据。
- [`@game-agent/contracts`](../contracts/README.zh.md) — `TransportAdapter`、`Observation`、`AgentEvent` 与 `UntrustedText` 类型定义。
- [`@game-agent/inbox`](../inbox/README.zh.md) — 由 `IngressGateway.accept` 写入的有界游标存储。
- [`@game-agent/intent-ledger`](../intent-ledger/README.zh.md) — 由 `EgressGateway` 与 `IngressGateway` 驱动的状态机。

-----

<a id="model-experience"></a>
## 模型体验

### `IngressGateway` 与 `EgressGateway.actions()`

#### 模型看到什么

模型仅能看到经 `cropFields` 过滤未列视图与字段、粗化数值并截断超长字符串/数组后生成的 `Observation` 视图和 `AgentEvent` 负载、被隔离标记为 `UntrustedText`（`speaker`、`channel`、`text` 与启发式 `flags`）的玩家消息，以及经 `EgressGateway.actions()` 确定性排序的 `ActionSpec[]` 目录。

#### Token 影响

三段式裁剪通过 `maxFieldsPerView`、`maxStringLength`、`maxArrayItems` 与数值粗化（`bucket`、`bands`、`significant`）严格限制每份快照与事件的体量；`tagPlayerText` 则对单条玩家发言施加长度上限（`maxPlayerTextLength` 默认 `500` 字符）。

#### KV Cache 影响

`EgressGateway.actions()` 使用 `compareCodeUnits` 排序，可在动作目录不变时跨步保持稳定的工具定义顺序，避免映射遍历顺序抖动破坏缓存；数值粗化也能降低 `Observation` 快照的高频变动。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了确定性网关策略与启发式文本筛查边界。

- **启发式文本标记并非安全边界**：`tagPlayerText` 仅运行基于英文基线的正则规则（`DEFAULT_SCREEN_RULES`）为 `UntrustedText.flags` 标注线索供规则节点判断；非英文语种需在配置中补充自定义 `screenRules`，且权限校验仍需由规则层独立实施。
- **不自动重试发送失败的指令**：`transport.send` 抛错时，`EgressGateway` 直接将意图置为 `in-doubt` 而不重试，需由调用方通过 `TransportAdapter.queryCommand` 对账（reconciliation）。
- **可见性策略采用默认拒绝**：任何未在 `VisibilityPolicy.views` 或 `VisibilityPolicy.events` 中列出的视图名或事件类型都会被清空字段（`observe` 会彻底省略未列视图）。
- **每日配额计数器仅存于内存**：`QuotaLimiter` 在内存映射中按 agent 统计当日用量并在跨日时丢弃旧日计数；进程重启后计数器会归零。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
