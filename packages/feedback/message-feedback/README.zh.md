---
description: "规范化的会话日志消息反馈服务（ctx.messageFeedback），支持基于 ifVersion 乐观并发控制对已定稿助手消息进行评分、备注、查询与删除。"
kind: "package-reference"
---

# `@game-agent/message-feedback`

[English](README.md) | 中文

## 概述

`@game-agent/message-feedback` 挂载 `MessageFeedbackService`（`ctx.messageFeedback`），用于为已定稿的助手消息保存正/负向评分、分类与受字节长度限制的备注。它提供支持 `ifVersion` 乐观并发控制的 Typert Remote 方法 `list`、`put` 与 `delete`，同时覆盖活跃会话（`ctx.sessions`）与冷持久化日志（`ctx.sessionPersistence`），且读写冷会话时不会实例化 agent（智能体）或活跃 `Session`。配置中必须显式提供 `maxNoteBytes`，活跃会话写入在刷新后会反向核验落盘一致性。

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

将 `MessageFeedbackService` 与 `@game-agent/session-persistence` 及 `@game-agent/session`（`ctx.sessions`）一同挂载，并在配置中提供正整数 `maxNoteBytes` 策略。

<a id="when-to-choose-it"></a>
### 何时选用

当 UI 或 RPC 控制器需要对单条助手消息执行 `'positive' | 'negative'` 评分、可选备注及基于版本校验的更新与删除（覆盖活跃与冷会话）时选用本包。若仅需 `/feedback <text>` 或整段会话备注，请选用 [`@game-agent/command-feedback`](../command-feedback/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；`inject = ['sessionPersistence', 'sessions']`，[`src/index.ts`](src/index.ts) 中 `maxNoteBytes` 为必填字段且无默认值：

```yaml
- id: message-feedback
  name: '@game-agent/message-feedback'
  config:
    maxNoteBytes: 4096
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `maxNoteBytes` | `number` | 必填 | 正安全整数（`>= 1`）；允许 `note` 的最大 UTF-8 字节长度 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`MessageFeedbackService`（`TypertRemoteService`）通过 `operationTails` 按 `sessionId` 串行化操作，并在 fiber 释放时关闭准入（`mutationAdmissionOpen = false`）等待队列排空。`currentItems` 使用 Zod schema 校验持久化的 `feedback/message-put` 与 `feedback/message-delete` 负载，并仅保留 `sessionId` 匹配当前会话的条目（排除分叉继承自父会话的反馈）。`put` 验证 `messageId` 来自追加来源的 `assistant/message`（`isAppendSurfaceEvent`）、检查 `ifVersion`、拒绝空白或超长备注（`note-blank`、`note-too-large`），并在值未变化时跳过追加新事件。热写入通过 `ctx.sessions.flush(live)` 刷盘后复读 `ctx.sessionPersistence` 确认持久化成功；冷写入直接通过 `sessionPersistence.open(sessionId, 'write')` 追加并刷盘，随后并行触发 `'feedback/committed'`（`mode: parallel`）。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `MessageFeedbackService`（`ctx.messageFeedback`）、`Config`、`@Remote` 处理器与 `feedback/committed` 事件 |
| [`src/types.ts`](src/types.ts) | 纯类型 `./types` 词汇表、`SessionEventMap` 反馈事件及请求/结果判别联合类型 |
| [`locale/en.json`](locale/en.json) | 英文服务元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文服务元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/command-feedback`](../command-feedback/README.zh.md) — 提供 `FEEDBACK_CATEGORIES` 与会话级 `feedback/record` 事件。
- [`@game-agent/session-persistence`](../../session/session-persistence/README.zh.md) — 支撑冷读写与热会话持久化校验的存储 seam。
- [`@game-agent/session`](../../core/session/README.zh.md) — 定义 `SessionEventMap` 与 `isAppendSurfaceEvent`。
- [`@game-agent/session-telemetry-otel`](../../session/session-telemetry-otel/README.zh.md) — 消费 `feedback/committed` 与 `feedback/record` 以授权日志导出。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`feedback/message-put` 与 `feedback/message-delete` 均属于不带 `surfaceOp` 的仅日志会话事件，永远不会进入派生模型历史或请求内容。

#### KV Cache 影响

热会话与冷会话上的消息反馈变更均不触碰 `session.surface`、系统提示词或请求头，因此对模型 KV Cache 状态无任何影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 源码核验的当前边界：

- `Config.maxNoteBytes` 没有默认值；未传入正安全整数将在服务构造期抛出 `TypeError`。
- `put` 仅接受源自追加事件（`isAppendSurfaceEvent`）的 `assistant/message` 对应的 `messageId`，对用户消息、工具结果或替换事件均返回 `target-not-found`。
- 活跃会话写入依赖已挂载的持久化监听器将事件刷新到 `ctx.sessionPersistence`，若无持久化监听器参与则抛出错误；`feedback/committed` 事件仅在冷路径提交时触发。
- `currentItems` 严格按 `event.data.sessionId === sessionId` 过滤，因此分叉前记录在父会话上的反馈不会延续为子会话自身的反馈条目。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
