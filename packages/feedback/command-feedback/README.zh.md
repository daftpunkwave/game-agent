---
description: "仅日志记录的会话反馈插件，注册 /feedback 命令、ctx.sessionFeedback.record Remote、FEEDBACK_CATEGORIES 与 feedback/record 会话事件。"
kind: "package-reference"
---

# `@game-agent/command-feedback`

[English](README.md) | 中文

## 概述

`@game-agent/command-feedback` 将会话级人工反馈记为仅日志 `feedback/record` 事件，既不启动模型轮次，也不进入 `session.surface`。挂载本插件会在 `ctx.commands` 上注册 `/feedback <text>`，并在 `ctx.sessionFeedback` 上挂载暴露 `sessionFeedback.record` Remote 的 `SessionFeedbackService`（仅限活跃会话）。调用方也可传入 `FEEDBACK_CATEGORIES` 枚举直接调用 `recordFeedback(session, entry)`。追加写入即时生效但不会立即刷盘，且 Remote 仅支持内存中的活跃会话。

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

将 `command-feedback` 与 `@game-agent/commands` 和 `@game-agent/session`（`ctx.sessions`）一同挂载，即可在命令适配器中启用 `/feedback` 并通过 Typert RPC 暴露 `sessionFeedback.record`；浏览器端可单独导入 `@game-agent/command-feedback/types` 获取共享分类与负载类型。

<a id="when-to-choose-it"></a>
### 何时选用

当需要采集整段会话反馈、斜杠命令反馈及标准 `FEEDBACK_CATEGORIES` 分类体系时选用本包。若需要针对冷持久化会话中的单条助手消息进行评分、备注或版本化删除，请改用 [`@game-agent/message-feedback`](../message-feedback/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；[`src/index.ts`](src/index.ts) 声明 `inject = ['commands']`（`SessionFeedbackService` 声明 `inject = ['sessions']`），无 `Config` 字段：

```yaml
- id: command-feedback
  name: '@game-agent/command-feedback'
```

直接辅助函数与分类入口：

- `FEEDBACK_CATEGORIES`：`['task-result', 'instruction-following', 'product-interaction', 'service-stability', 'resource-cost', 'security-privacy-permission', 'other']`。
- `recordFeedback(session, entry)`：去除 `entry.text` 首尾空白并省略空白文本；即使同时省略 `text` 与 `category` 仍会追加 `'feedback/record'`。
- `ctx.sessionFeedback.record({ sessionId, text?, category? })`：返回 `{ ok: true, value: { recorded: true } }` 或 `{ ok: false, error: { code: 'session-not-found', sessionId } }`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

`src/types.ts` 不包含 kernel（插件内核）或宿主运行时值，以便浏览器和 RPC 客户端通过 `./types` 安全导入 `FeedbackCategory`、`FeedbackRecord` 与 `SessionFeedbackRecord*`，同时向 `SessionEventMap` 合并 `'feedback/record'`。在 `src/index.ts` 中，`apply(ctx)` 将 `SessionFeedbackService`（`TypertRemoteService`，`@Remote('record')`）挂载到 `ctx.sessionFeedback`，并注册 `feedback` 命令（`recordInput: false`）。执行 `/feedback <text>` 时，若裁剪后输入为空则返回用法错误且不记入日志；非空输入会追加 `feedback/record` 并返回 `session.id` 及 `getOrCreateAnonymousUserId()`。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `FEEDBACK_CATEGORIES`、`recordFeedback`、`SessionFeedbackService`（`ctx.sessionFeedback`）与 `/feedback` 插件 |
| [`src/types.ts`](src/types.ts) | 纯类型 `./types` 词汇表、`SessionEventMap['feedback/record']` 与 `sessionFeedback.record` 类型 |
| [`locale/en.json`](locale/en.json) | 英文分类与命令标签 |
| [`locale/zh.json`](locale/zh.json) | 简体中文分类与命令标签 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/message-feedback`](../message-feedback/README.zh.md) — 支持逐条消息评分、备注、版本化编辑与冷持久化写入。
- [`@game-agent/commands`](../../interaction/commands/README.zh.md) — 命令注册表与 `CommandInvocation` 生命周期。
- [`@game-agent/anonymous-user-id`](../../identity/anonymous-user-id/README.zh.md) — `/feedback` 回执中附带的安装匿名标识。
- [`@game-agent/session`](../../core/session/README.zh.md) — 追加存放 `feedback/record` 事件的溯源会话日志。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`feedback/record` 事件不带 `surfaceOp`，绝不会进入派生模型上下文或对话历史，且 `/feedback` 不会发起任何模型轮次。

#### KV Cache 影响

本包仅追加仅日志元数据事件，不改动 `session.surface`、系统提示词或请求头，对 KV Cache 前缀无任何影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 源码核验的当前边界：

- `SessionFeedbackService.record` 仅通过 `ctx.sessions.get(sessionId)` 查找活跃会话，针对未挂载到内存的持久化会话会返回 `session-not-found`。
- `recordFeedback` 与 `sessionFeedback.record` 追加事件后不触发 `ctx.sessions.flush`，因此成功回执仅表示已追加至内存日志而非已落盘持久化。
- `/feedback` 拒绝空输入（`Usage: /feedback <text>`）且不从命令参数解析分类标签；指定 `category` 仅支持直接调用 `recordFeedback` 或 `sessionFeedback.record`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
