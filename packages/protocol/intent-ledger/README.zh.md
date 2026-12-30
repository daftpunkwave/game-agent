---
description: "指令全生命周期状态机，跟踪意图从 recorded、sent、accepted、overdue、in-doubt 到基于关联 id 结算的完整流转。"
kind: "package-library"
---

# @game-agent/intent-ledger

[English](README.md) | 中文

## 概述

`@game-agent/intent-ledger` 跟踪每条游戏指令从 `record` 经 `sent`、`accepted`、`overdue`（超期）或 `in-doubt`（状态存疑）直到终态结算（settlement）的全生命周期，确保已受理（accepted）回执绝不会被误认为已完成。`EgressGateway`、`IngressGateway`（`@game-agent/gateway`）及运行时对账（reconciliation）组件（`@game-agent/agent-runtime`）通过注入的 `Clock` 驱动 `IntentLedger` 状态流转。结算严格按服务端颁发的关联 id（correlation id）匹配事件，传输抛错会被记为 `in-doubt` 而不自动重发。所有账本记录均保存在内存中，持久化与通过 `TransportAdapter.queryCommand` 发起对账查询由调用方负责。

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

当需要保障指令单次记账语义、计算超期截止时间、根据入站事件结算异步已受理指令，或应用 `TransportAdapter.queryCommand` 对账结果时，应选用 `@game-agent/intent-ledger`。本包是纯库包，不包含 kernel（插件内核）插件入口。

### 入口用法

实例化 `new IntentLedger({ clock, graceMs, graceRatio, defaultSettleMs })`，随 `EgressGateway` 与 `IngressGateway` 推进状态，并定期调用 `collectOverdue()` 对超时意图执行对账。完整导出符号见 [`src/index.ts`](src/index.ts)。

```ts
import { IntentLedger } from '@game-agent/intent-ledger'

const ledger = new IntentLedger({ clock, graceMs: 5_000, graceRatio: 0.25, defaultSettleMs: 30_000 })
ledger.record(intent)
ledger.markSent(intent.intentId)
ledger.applyReceipt(intent.intentId, { kind: 'accepted', correlationId: 'corr-1', expectedSettleAt: clock.now() + 10_000 })
const match = ledger.settleFromEvent(rawEvent) // { kind: 'settled' | 'duplicate' | 'external' }
```

重复记录、未知意图标识或非法状态跃迁会抛出带错误码 `DUPLICATE_INTENT`、`UNKNOWN_INTENT` 或 `ILLEGAL_TRANSITION` 的 `GameAgentError`。`settleFromEvent` 会忽略缺少 `correlationId` 或 `settlement` 的事件，直接返回 `{ kind: 'external' }` 而不抛错。

### 恢复指令状态

同一 agent 的新回执若复用账本仍保留的 `correlationId`，账本会保留原来的映射，将新指令标为 `in-doubt`。迟到事件只能匹配原来的意图。请用可信的单条指令结果核对新意图。

将 `ledger.checkpoint()` 保存为 JSON。加载动作目录前，在新账本上调用 `ledger.restore(checkpoint, agentId)`。`recorded` 指令以 `rejected` 关闭，未收到回执的 `sent` 指令转为 `in-doubt`。检查点也将经过 `prepareSend` 的指令视为已发送。恢复时不会重发指令。

`open()` 和 `collectOverdue()` 只遍历未决意图。账本默认保留最近结束的 1,000 条记录，可通过 `terminalCapacity` 调整上限。即使宿主重启后从头分配 ID，`scopedId` 仍可依据累计记账数 `recordedCount` 区分新意图。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`IntentLedger` 对九种状态（`recorded`、`sent`、`accepted`、`overdue`、`succeeded`、`failed`、`rejected`、`in-doubt`、`unknown`）强制执行显式状态转移表，其中 `succeeded`、`failed`、`rejected` 与 `unknown` 为终态（`IntentLedger.isTerminal`）。`applyReceipt` 处理 `accepted` 回执时，会建立 `(agentId, correlationId) -> intentId` 索引，并将截止时间 `deadline` 计算为 `expectedSettleAt + max(graceMs, expectedDuration * graceRatio)`（若无 `expectedSettleAt`，则取 `now + defaultSettleMs`）。`collectOverdue()` 将超时的 `accepted` 条目迁至 `overdue`，供运行时调用 `TransportAdapter.queryCommand` 并把状态交由 `resolveReconciliation` 处理。若对 `in-doubt` 条目对账返回 `pending`，由于缺少先前的已受理基线，`resolveReconciliation` 会将其转为 `unknown`。`entry.history` 保留首次受理和最近一轮超期后仍在等待的记录。`pendingChecks` 累计统计返回 `pending` 的查询次数。加载旧检查点时也会压缩重复轮次。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `IntentLedger`、`IntentState`、`LedgerEntry`、`SettlementMatch`、`LedgerOptions` 与转移规则 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/protocol/`](../README.zh.md) — 协议边界分组索引。
- [协议网关子系统](../../../docs/subsystems/protocol.zh.md) — 状态转移图与对账生命周期。
- [`@game-agent/gateway`](../gateway/README.zh.md) — 调用 `record`、`markSent`、`markInDoubt`、`applyReceipt` 与 `settleFromEvent`。
- [`@game-agent/contracts`](../contracts/README.zh.md) — 定义 `GameIntent`、`CommandReceipt`、`CommandStatus` 与 `RawGameEvent`。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/gateway` 与 `@game-agent/agent-runtime` 将结算后的 `outcome`/`reason` 返回给行为树（behavior tree）`action` 节点（`TreeHost.handleStatus`）与决策摘要，本包自身不格式化提示词。

#### KV Cache 影响

本包对 KV Cache 无直接影响；将等待中的 `accepted`/`overdue` 轮询收敛在账本与行为树内部，可避免在指令等待服务端结算期间重复触发 LLM（大语言模型）轮次。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

宿主负责保存检查点和查询指令状态。

- **历史有界**。淘汰终态条目时，账本也会清理对应的关联记录。此后再收到匹配事件会按外部事件处理。
- **严格依赖关联 id 匹配**：`settleFromEvent` 仅在事件同时携带 `correlationId` 与 `settlement` 且该 `correlationId` 曾由 `accepted` 回执注册时才触发结算；未获回执的 `in-doubt` 指令无法仅靠事件结算，必须依赖 `resolveReconciliation`。
- **将 `in-doubt` 对账为 `pending` 时的降级处理**：对非 `overdue` 状态（如 `in-doubt`）传入 `{ kind: 'pending' }` 调用 `resolveReconciliation` 会将其迁移至 `unknown`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
