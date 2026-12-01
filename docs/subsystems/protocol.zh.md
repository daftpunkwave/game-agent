# 协议网关子系统

[English](protocol.md) | 中文

`protocol` 子系统（`packages/protocol/`）掌管游戏连接层与 agent（智能体）认知层之间的唯一边界。所有跨边界传输必须且只能通过本组四个纯净包流转。

## 包含的包

| 包名 | 职责 | 核心导出 |
|---|---|---|
| [`@game-agent/contracts`](../../packages/protocol/contracts/README.zh.md) | 协议词汇表与 `TransportAdapter` 端口定义 | `TransportAdapter`、`GameIntent`、`CommandReceipt`、`CommandStatus`、`RawGameEvent`、`RawSnapshot`、`ActionSpec`、`validateJson` |
| [`@game-agent/gateway`](../../packages/protocol/gateway/README.zh.md) | 单一出站网关与单一人站网关 | `EgressGateway`、`IngressGateway`、`QuotaLimiter`、`VisibilityPolicy`、`cropFields`、`tagPlayerText` |
| [`@game-agent/inbox`](../../packages/protocol/inbox/README.zh.md) | 基于单调游标的有界事件收件箱 | `EventInbox`、`InboxEntry`、`InboxOptions` |
| [`@game-agent/intent-ledger`](../../packages/protocol/intent-ledger/README.zh.md) | 指令全生命周期状态机 | `IntentLedger`、`LedgerEntry`、`IntentState`、`SettlementMatch` |

## 出站路径（`EgressGateway`）

每条指令经 `EgressGateway.dispatch` 按固定顺序依次执行四个阶段：

1. 根据传输层当前 `ActionSpec` 目录校验动作名称（`UNKNOWN_ACTION`），并用 JSON Schema 校验 `args`（`INVALID_ARGS`）。
2. 检查并扣减 `QuotaLimiter` 配额（超过每日总额或单动作上限时以 `QUOTA_EXHAUSTED` 拒绝）。
3. 将 `GameIntent` 记入 `IntentLedger`（`recorded`），按注入 `Rng` 生成的抖动窗口等待（若取消信号触发则干净放弃）。
4. 将状态标记为 `sent` 并调用 `transport.send`，根据回执流转：立即完成（`succeeded`）、已受理并记录 `correlationId` 与结算截止时间（`accepted`），或服务端拒绝（`rejected`）。

一旦 `transport.send` 抛出异常，`IntentLedger` 会将该意图标记为 `in-doubt`（状态存疑）而非 `failed`，更不会静默重发，从而保护会消耗游戏内资源的动作（`ActionSpec.consumesResources`）。

## 入站路径（`IngressGateway`）

所有服务端事件与快照都通过 `IngressGateway` 进入运行时：

1. 趁原始关联字段尚在，优先调用 `IntentLedger` 对带 `correlationId` 的事件执行结算匹配（`settleFromEvent`）。
2. 按不可变的三段顺序依据 `VisibilityPolicy` 裁剪 `raw.fields`（或对快照调用 `observe` 裁剪 `raw.views`）：字段白名单（默认拒绝）、数值粗化（`bucket`、`bands`、`significant`）、体积预算（`maxStringLength`、`maxArrayItems`、`maxFieldsPerView`）。
3. 通过 `tagPlayerText` 将 `raw.playerText` 标记为非可信文本（`UntrustedText`），确保玩家聊天或邮件绝不会冒充系统指令。
4. 将去重后的 `AgentEvent` 写入 `EventInbox`；收件箱通过单调游标支持断点续读，并在超出容量上限时淘汰最早条目并累计 `dropped` 计数。
