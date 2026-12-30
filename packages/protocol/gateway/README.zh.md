---
description: "单一出站网关 EgressGateway 与单一入站网关 IngressGateway，负责动作校验、每日配额、抖动延迟、三段式可见性裁剪与非可信文本标记。"
kind: "package-library"
---

# @game-agent/gateway

[English](README.md) | 中文

## 概述

`@game-agent/gateway` 通过单一出站网关和单一入站网关将无头客户端连接到游戏。`EgressGateway` 在发送指令前检查可见状态、互斥组和每日配额。`IngressGateway` 按 agent（智能体）的可见范围过滤观测、事件和指令结果。发送抛错时，意图进入 `in-doubt`（状态存疑），网关不会自动重试。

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

在 agent 运行时（`@game-agent/agent-runtime`）或模拟程序中使用 `@game-agent/gateway` 将 `TransportAdapter` 接入认知层。只有出站网关可以调用 `TransportAdapter.send`。行为树（behavior tree）和 LLM（大语言模型）接收裁剪后的游戏数据。

### 入口用法

传入注入端口（`Clock`、`Rng`、`IdSource`、`IntentLedger`、`EventInbox`、`TraceSink`、`VisibilityPolicy` 与 `QuotaLimiter`）分别构建 `EgressGateway` 与 `IngressGateway`。完整导出类型与辅助函数见 [`src/index.ts`](src/index.ts)。

```ts
import { EgressGateway, IngressGateway, QuotaLimiter } from '@game-agent/gateway'

const quota = new QuotaLimiter({ dailyTotal: 500, dayOffsetMinutes: 480 }, clock)
const ingress = new IngressGateway({ ledger, inbox, policy: visibilityPolicy, trace })
let latestObservation = ingress.observe(await transport.snapshot('a1'))
const egress = new EgressGateway({
  transport, ledger, quota, clock, rng, ids, jitter: { minMs: 300, maxMs: 1200 }, delay, trace,
  observation: () => latestObservation,
})

egress.setCatalog(await transport.listActions())
const outcome = await egress.dispatch({ agentId: 'a1', action: 'harvest', args: { plot: 1 }, source: 'tree' })
```

发送前遭拒时，`EgressGateway.dispatch` 返回 `{ kind: 'refused', code }`。发送抛错时返回 `{ kind: 'in-doubt', entry }`，收到回执后返回 `{ kind: 'dispatched', entry }`。查看 `entry.state` 可区分游戏拒绝（`rejected`）、已受理待结算（`accepted`）和成功（`succeeded`）。若拒绝发生在意图记账后，结果还会包含 `intentId`。`IngressGateway.accept` 返回 `{ kind: 'stored', entry, settlement }`，收件箱发现事件重复时返回 `{ kind: 'duplicate', settlement }`。

### 检查动作可用性

用 `IngressGateway.observe` 的输出更新 `latestObservation`。调用 `egress.availability(agentId, action)` 可预先检查目录和[动作语义](../contracts/README.zh.md)，不会占用互斥组或消耗配额。

| 结果 | 含义 |
|---|---|
| `available` | 语义检查通过。派发时仍会校验参数并检查配额。 |
| `UNKNOWN_ACTION` | 动作目录中没有该动作。 |
| `PRECONDITION_UNKNOWN` | 缺少该 agent 的观测，或缺少必需的视图或顶层字段。 |
| `PRECONDITION_UNMET` | 可见值不满足比较条件。数值比较不会转换字符串。 |
| `ACTION_CONFLICT` | 同一 agent 的另一条未结意图占用了互斥组。 |

出站网关在预占配额之前检查所有已声明的前置条件，在抖动结束后再次检查。意图记账时立即占用互斥组，直到账本条目进入终态才释放。超期对账和发送状态存疑期间仍然占用。其他拒绝码包括 `INVALID_ARGS`、`QUOTA_EXHAUSTED` 和 `CANCELLED`。

### 取消未发送的指令

若传入的 `signal` 已中止，网关返回 `CANCELLED`，不记录意图。抖动期间中止时，即使延迟函数忽略取消信号，网关也会立即关闭未发送的意图并释放互斥组。取消指令或前置条件复核未通过时，网关将 `QuotaLimiter.reserve()` 预占的额度退回原计费日，且仅退回一次。

`dispatch(command, signal, onReceipt, lifecycle)` 的第四个参数可选，用于提供同步回调 `lifecycle.onSending()`。网关在调用 `markSent` 后、调用 `transport.send` 前触发该回调。调用方可在此时停止向这条指令转发任务取消请求。传输层仍会收到 `signal`。指令一旦发出，即使游戏拒绝执行或发送结果存疑，也会计入配额。

### 合并增量观测

每次更新先通过 `IngressGateway.observe` 裁剪。增量更新会替换视图中本次提供的每个顶层字段。把该视图的原始字段传给 `visibleRoots(view, patch)`，确定要清除哪些旧值。例如，策略允许查看 `profile.name`，而新的 `profile` 只包含隐藏字段时，旧名称也应消失。

合并裁剪后的值，再调用 `retainVisible(observation)`。它按策略顺序应用白名单，每个视图最多保留 `maxFieldsPerView` 条匹配规则。嵌套路径分别计数，父级规则保留该字段裁剪后的完整值。这一步不会再次降低数值精度或截断字符串。读取策略和数据时只查找自有属性。

### 控制动作结果的可见范围

按动作名配置 `VisibilityPolicy.actionResults`，允许 agent 查看回执和状态查询中的指定字段。例如，以下规则允许一个动作返回计数，另一个动作返回标量值或玩家可见的失败原因。

```ts
const actionResults = {
  activate: { fields: [{ path: 'count' }] },
  inspect: { fields: [{ path: 'value' }, { path: 'reason' }] },
}
```

`IngressGateway.commandFeedback` 默认只提供状态和标识信息。成功结果为对象时，直接列出允许查看的字段。非对象结果使用 `value`。游戏拒绝指令或执行失败时，只有显式允许 `reason` 才会提供原因。请仅允许向玩家公开的原因。传输异常和超期诊断信息不会传给模型。事件结算仍按事件类型使用 `VisibilityPolicy.events`。所有允许查看的字段均经过同样的数值粗化和体积限制。

### 接管和重启时保护指令发送

如果传输层返回重复的关联 ID，网关报告 `in-doubt`，不会通知已受理。对于本次会话中结果存疑的派发，网关同样阻止同一 agent 再次发送相同动作与参数，直到原意图进入终态。

配置 `authorize(command, intentId?)`，在准入和发送前检查控制权。宿主可在可选的 `beforeSend()` 回调中，将账本和 `egress.quotaCheckpoint()` 一起持久化，再交给传输层。写入失败返回 `CHECKPOINT_FAILED`。写入完成后，网关再次检查取消信号、可见前置条件与控制权。若控制权已经转移，返回 `NOT_AUTHORIZED`。

恢复账本并调用 `egress.restoreQuota(checkpoint, agentId)` 后，再调用 `setCatalog` 重建互斥组占用。消耗资源的意图还会在检查点中携带 `resourceRecovery`，记录预留身份和待执行的结算。对账会在当前 owner 下恢复或转移预留，再重试记录的 commit 或 release。恢复意图完成结算或被安全证明已经释放前，即使没有互斥组，网关也会拒绝同一 agent 提交的同名、同参数动作，返回 `ACTION_CONFLICT`。

用 `QuotaPolicy.dailyTotal` 限制全部动作的每日总次数，`dailyPerAction` 限制单个动作，`dailyGroups` 为一组动作设置共享上限。例如，`dailyGroups: [{ actions: ['chat', 'mail'], limit: 5 }]` 允许每个 agent 每天通过这两个动作合计发送五次。每组至少列出一个动作名，组内不得重复。名称不能为空，首尾不得含有空白字符。次数上限必须是非负安全整数。上限为零时禁止执行对应动作。

动作所属的每个组都必须有剩余额度。`QuotaLimiter` 对各动作已有的计数求和，包含预占次数。组内额度用尽时返回 `scope: 'group'`。更改分组后恢复检查点，新限额会应用到已记录的计数。`dayOffsetMinutes` 以整数分钟设置每日重置时间相对于 UTC 的偏移量。

通过 `QuotaPolicy.spending` 为每个 agent 设置币种 `currency`、每日上限 `dailyLimit` 和累计上限 `totalLimit`。网关对 `semantics.costs` 中匹配币种的金额求和。消耗资源的动作未声明成本时返回 `COST_UNKNOWN`。检查点略过仍在抖动等待的预占额度，计入已准备发送的指令。恢复时的币种和日界偏移量须与检查点一致。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`EgressGateway.actions()` 使用 `compareCodeUnits` 对 `ActionSpec` 排序。派发时生成格式为 `${agentId}:${intentId}` 的 `idempotencyKey`，并通过账本条目跟踪互斥组占用。`IngressGateway.accept` 先通过 `correlationId` 匹配结算。随后 `cropFields` 依次应用字段白名单、数值粗化和体积预算。最后 `tagPlayerText` 标记玩家消息，`EventInbox.append` 存储事件。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出网关、配额限制器、非可信文本（untrusted text）封装与可见性裁剪 |
| [`src/egress.ts`](src/egress.ts) | `EgressGateway`、`ActionAvailability`、`ProposedCommand`、`RefusalCode`、`DispatchOutcome` 和 `JitterPolicy` |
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

决策运行时可以向模型提供裁剪后的 `Observation` 视图、`AgentEvent` 负载和 `ActionFeedback`，以及允许使用的动作和当前可用性。玩家消息仍以独立的 `UntrustedText` 数据提供。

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
- **声明成本**。网关按动作目录中的金额为每次发送预占额度。游戏未声明的成本或动态扣费需要游戏侧控制。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
