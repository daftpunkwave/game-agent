---
description: "protocol 包分组：位于 packages/protocol/ 下的游戏到 agent 词汇表、TransportAdapter 端口、单一入站/出站网关、有界事件收件箱与意图账本。"
kind: "package-group"
---

# `protocol/` — 游戏协议边界

[English](README.md) | 中文

## 概述

`protocol` 包分组掌管游戏连接层与 agent（智能体）认知层之间的唯一边界。所有游戏指令都必须经过 `EgressGateway`（`@game-agent/gateway`）与 `IntentLedger`（`@game-agent/intent-ledger`），所有服务端事件与快照都必须通过 `IngressGateway` 与 `EventInbox`（`@game-agent/inbox`）流转，并统一使用 `@game-agent/contracts` 定义的类型词汇。受分层规则约束，本分组不直接依赖任何传输实现或 I/O，`TransportAdapter` 适配器（adapter）均位于 `packages/transport/`。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

本分组包含四个纯库包，共同保障每个 agent 运行时的单一出站与单一入站不变量。

| 包目录 | 类型 | 职责 |
|---|---|---|
| [`contracts/`](contracts/README.zh.md) | `package-library` | `TransportAdapter` 端口、`GameIntent`、`CommandReceipt`、`RawGameEvent`、`Observation`、`UntrustedText` 与 `validateJson` |
| [`gateway/`](gateway/README.zh.md) | `package-library` | `EgressGateway`、`IngressGateway`、三段式 `cropFields`、`tagPlayerText` 与每日 `QuotaLimiter` |
| [`inbox/`](inbox/README.zh.md) | `package-library` | 基于单调游标（cursor）与滑动窗口 `eventId` 去重的有界 `EventInbox` |
| [`intent-ledger/`](intent-ledger/README.zh.md) | `package-library` | `IntentLedger` 指令状态机、关联 id（correlation id）结算、超期（overdue）判定与对账（reconciliation） |

<a id="related-documentation"></a>
## 相关文档

- [协议网关子系统](../../docs/subsystems/protocol.zh.md) — 出站、入站与账本结算的固定阶段顺序。
- [系统架构](../../docs/architecture.zh.md) — 从 `TransportAdapter` 到 `TreeRunner` 与 `DecisionEngine` 的端到端数据流。
- [新增游戏适配器](../../docs/cookbook/adding-a-game-adapter.zh.md) — 如何基于 `@game-agent/contracts` 实现 `TransportAdapter`。

<a id="dev-note"></a>
## 开发备注

无。
