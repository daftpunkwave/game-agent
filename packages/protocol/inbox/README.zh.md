---
description: "基于单调游标的有界 AgentEvent 事件收件箱，支持滑动窗口 eventId 去重与溢出计数。"
kind: "package-library"
---

# @game-agent/inbox

[English](README.md) | 中文

## 概述

`@game-agent/inbox` 将单个 agent（智能体）经过处理后的 `AgentEvent` 记录保存在单调递增游标（cursor）之后，使行为树（behavior tree）与决策运行时能够断点续读而不重复消费。`IngressGateway` 通过 `EventInbox.append` 写入事件，消费方通过 `readAfter(cursor, limit)` 拉取新事件，并通过 `acknowledge(cursor)` 释放已处理槽位。内存用量受 `capacity` 与 `dedupeWindow` 严格约束，超出容量时会淘汰最早条目并递增 `dropped`。调用方可以保存 JSON 检查点，重启后从中恢复。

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

当需要在 `IngressGateway` 与 agent 运行时或行为树 `wait-event` 节点（`countEventsAfter`）之间缓冲入站 `AgentEvent` 时，应选用 `@game-agent/inbox`。本包为纯内存库，不提供 kernel（插件内核）插件接口。

### 入口用法

实例化 `new EventInbox({ capacity, dedupeWindow })`，写入来自 `IngressGateway` 的 `AgentEvent`，从已保存的游标之后读取增量条目，并在消费完成后确认游标。完整导出成员见 [`src/index.ts`](src/index.ts)。

```ts
import { EventInbox } from '@game-agent/inbox'

const inbox = new EventInbox({ capacity: 256, dedupeWindow: 1024 })
const stored = inbox.append(agentEvent) // InboxEntry | undefined (when duplicate)
const batch = inbox.readAfter(0, 50)
if (batch.length > 0) inbox.acknowledge(batch.at(-1)!.cursor)
```

若 `event.eventId` 仍位于 `dedupeWindow` 窗口内，`append` 返回 `undefined` 且不推进 `lastCursor`；当保留条目数超过 `capacity` 时，最早的未确认条目会被移出，`dropped` 计数加 `1`。

将 `inbox.checkpoint()` 保存为 JSON。重启后在新收件箱上调用 `inbox.restore(checkpoint, agentId)`，恢复游标、未确认条目、丢弃计数和最近的事件 ID，包括已确认事件的 ID。恢复时若调低 `capacity`，较早的超额条目会被丢弃并计入 `dropped`。恢复的 ID 历史受当前 `dedupeWindow` 限制。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`EventInbox` 从 `1` 开始分配严格单调递增的整数游标（首次写入前 `lastCursor` 返回 `0`）。已保留的条目按游标升序存放在数组中，同时使用 `@game-agent/deque` 的 `Deque<string>` 与 `Set<string>` 共同追踪最近的 `eventId`，当记录数超过 `dedupeWindow` 时，`remember()` 可在均摊 `O(1)` 时间内淘汰最早的标识。`readAfter(cursor, limit)` 返回满足 `entry.cursor > cursor` 的前 `limit` 条记录，而 `acknowledge(cursor)` 仅从数组头部移除已确认条目，不会回退 `nextCursor` 或清空 `recentIdSet`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `EventInbox`、`InboxEntry` 与 `InboxOptions`（`capacity`、`dedupeWindow`） |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`packages/protocol/`](../README.zh.md) — 协议边界层分组概览。
- [协议网关子系统](../../../docs/subsystems/protocol.zh.md) — `EventInbox` 在入站流水线末端的位置与契约。
- [`@game-agent/gateway`](../gateway/README.zh.md) — `IngressGateway.accept` 将去重后的事件写入本包。
- [`@game-agent/contracts`](../contracts/README.zh.md) — 定义每个 `InboxEntry` 存储的 `AgentEvent` 结构。

-----

<a id="model-experience"></a>
## 模型体验

间接影响：通过 `@game-agent/gateway` 与下游运行时将近期 `EventInbox` 条目送入 `DecisionEngine` 上下文或行为树 `wait-event` 节点；本包自身不构造模型提示词。

#### KV Cache 影响

本包对 KV Cache 无直接影响；及时确认已消费条目并限制 `readAfter(..., limit)` 的批量大小，可保持传入下游决策的事件窗口紧凑。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制来源于刻意精简的纯内存环形缓冲区设计。

- **本地连续性**。检查点保留本地事件窗口。上游事件流出现缺口时，需由宿主处理。
- **有界去重窗口**：当新增唯一事件数超过 `dedupeWindow` 后，最早的 `eventId` 会从 `recentIdSet` 中淘汰，极晚到达的重复事件可能被再次收录。
- **超容直接丢弃旧条目**：当未确认条目超出 `capacity` 时，`append` 会静默淘汰头部最早条目（`entries.shift()`），仅通过递增 `inbox.dropped` 反映溢出。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
