---
description: "在模型请求、顶层工具副作用与步骤完成边界触发会话持久刷盘的语义检查点插件。"
kind: "package-reference"
---

# @game-agent/session-checkpoint-policy

[English](README.md) | 中文

## 概述

`@game-agent/session-checkpoint-policy` 通过 `inject = ['llm', 'sessionPersistence', 'sessions', 'tools']` 在关键语义边界自动刷盘 [`ctx.sessionPersistence`](../session-persistence/README.zh.md)。它不在每次内存事件追加时盲目 `fsync`，而是在发起外部模型请求前、派发顶层工具副作用前以及代理步骤完成时触发精确刷盘，兼顾崩溃恢复一致性与低 I/O 开销。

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

### 何时选择

在生产配置（如 `@game-agent/base`）中与 `@game-agent/session-persistence-jsonl` 或 `@game-agent/session-persistence-sqlite` 配合挂载 `@game-agent/session-checkpoint-policy`，确保进程意外崩溃时不会丢失已发出的模型调用或工具边界之前的事件状态。

### 最小配置

`@game-agent/session-checkpoint-policy` 在 [`src/index.ts`](src/index.ts) 中导出 `name`、`inject` 与 `apply`，不接收额外配置字段（`config: {}`）：

```yaml
- id: session-checkpoint-policy
  name: '@game-agent/session-checkpoint-policy'
  config: {}
```

检查点时序与崩溃恢复契约可参见 [`src/index.ts`](src/index.ts) 及 `tests/crash-recovery.e2e.ts`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

持久化后端通常会利用内存写缓冲（`LiveWriteBuffer`）批量落盘以提升吞吐。`apply` 通过 `ctx.effect` 监听 `ctx.llm`、`ctx.tools` 与 `ctx.sessions` 拦截钩子，仅在产生不可逆外部交互（LLM 请求或工具执行）之前及步进结束节点上向 `ctx.sessionPersistence` 发出 `flush()` 请求。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'session-checkpoint-policy'`），在 `llm`、`tools` 与 `sessions` 边界挂接刷盘点 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-persistence`](../session-persistence/README.zh.md) — 在检查点执行刷盘的 `ctx.sessionPersistence` seam。
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.zh.md) — 配合检查点冲刷写缓冲的具体 JSONL 后端。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-checkpoint-policy` 只在运行时边界将数据刷写到持久化后端，不会影响模型提示词、消息或工具列表。

#### KV Cache 影响

本包不增删任何上下文消息或系统提示词，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

持久性保障依赖外部挂载组合以及语义边界覆盖范围：

- 要求同时挂载 `llm`、`sessionPersistence`、`sessions` 与 `tools` 四项服务。
- 位于两个检查点之间尚在写缓冲内的数据仅保留在内存，直至下次请求、工具执行或步骤结束触发刷盘。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
