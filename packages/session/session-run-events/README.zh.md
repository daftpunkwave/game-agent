---
description: "把持久会话事件纯函数式地投影为有界运行事件，供 headless --json 事件流与远程客户端共用。"
kind: "package-library"
---

# @game-agent/session-run-events

[English](README.md) | 中文

## 概述

`@game-agent/session-run-events` 把持久会话事件转换为运行事件，即 `game-agent --profile headless --json` 输出的逐行事件词汇：`status` 边界、已提交的 `thinking` 与 `text`、`tool_call`、`tool_result` 以及审批审计事件对。`createRunEventProjector` 按结构读取每个事件，因此宿主内存中的事件与 `session/follow` 下发的线上事件投影结果相同；`boundJsonLine` 按单个字符串与整行的字节上限序列化一个运行事件。所有字段与 attach 专有事件见[运行事件 JSON 参考](../../../docs/subsystems/run-events.zh.md)。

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

### 适用场景

凡是输出运行事件的地方都使用 `@game-agent/session-run-events`，让所有输出方共用一套词汇：headless 的 `--json` 事件流用它投影本次 Agent 的事件，远程客户端用它投影所跟随会话的事件。本包是纯工具库，没有运行时依赖、kernel（插件内核）插件、kernel 增强声明或仅限 Node.js 的 API，宿主代码、Node 客户端代码与浏览器代码都可以导入。

### 入口点

每个会话创建一个投影器，按日志顺序喂入该会话的事件，入口为 [`src/index.ts`](src/index.ts)：

```ts
import { boundJsonLine, createRunEventProjector } from '@game-agent/session-run-events'

const projector = createRunEventProjector()
for (const runEvent of projector.project(event)) stdout.write(`${boundJsonLine(runEvent)}\n`)
```

字段形状不符时跳过该字段而不抛错，因为线上数据不可信。开头的 `session` 事件与结尾的回答由各输出方自己负责。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

每个投影事件都对应一个提交点：文本与推理只来自已提交的 `assistant/message` 内容，从不来自可能被重试的进行中尝试，所以事件流不会出现持久日志里没有的内容。投影器只保存一项状态，即当前步骤的用量：被重试的尝试只把计费 token 留在它的 `assistant/attempt` 流里，因此用量按尝试累加，任一尝试缺少用量样本时整步省略。字节长度直接由字符串计算，截断使用 `TextEncoder` 与 `TextDecoder`，与 Node.js `Buffer` 的解码结果一致（丢弃被截断的末尾字符，保留开头的字节序标记）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，导出投影器与整行截断 |
| [`src/project.ts`](src/project.ts) | `createRunEventProjector`、`RunEvent`、`RunEventSource`、`RunStepUsage` 与按步用量累计 |
| [`src/bound.ts`](src/bound.ts) | `boundJsonLine`、`MAX_STRING_BYTES`（8 KiB）、`MAX_EVENT_BYTES`（32 KiB）与 64 层深度截断 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化、投影与格式包组概览。
- [`@game-agent/headless`](../../bundle/headless/README.zh.md) — 用本包投影本次 Agent 事件的 `--json` 事件流。
- [`@game-agent/api-session-controller`](../../api/session-controller/README.zh.md) — `session/follow`，远程客户端投影的线上事件来源。
- [运行事件 JSON 参考](../../../docs/subsystems/run-events.zh.md) — 事件字段与输出上限。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-run-events` 只在会话事件提交后为输出流改写其形状，不涉及模型提示词或工具。

#### KV Cache 影响

本包只为输出读取已提交的事件，对模型 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

投影只覆盖当前运行事件流会报告的事件：

- 用户消息与提问由各输出方自行处理；审批审计事件会被投影，回答端客户端则可将其与转发请求配对。
- 一个投影器保存一个会话当前步骤的用量，跟随多个会话的输出方需要为每个会话各建一个投影器。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
