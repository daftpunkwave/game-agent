---
description: "抽象持久会话存储 seam（ctx.sessionPersistence），统一单写者句柄、连续序号与未知格式 fail-closed 拒绝契约。"
kind: "package-reference"
---

# @game-agent/session-persistence

[English](README.md) | 中文

## 概述

`@game-agent/session-persistence` 定义了 `SessionPersistence` 抽象服务契约（`ctx.sessionPersistence`），将 `@game-agent/session` 与宿主控制器和磁盘存储后端（`session-persistence-jsonl`、`session-persistence-sqlite`）解耦。包内规定了仅追加 `SessionHandle` 读写句柄、共享写入合法性断言（`assertContiguous`、`validateStoredEvents`）及强类型故障（`SessionFormatUnsupportedError`、`SessionOwnershipLostError`），确保无法识别或损坏的日志会被显式拒绝而非静默误读。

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

当上层模块需要经由 `ctx.sessionPersistence` 读写持久化会话日志，或实现需通过 `contract.ts` 与 `live-write-contract.ts` 验证的新存储后端时，依赖本包。实际运行 profile 必须同时挂载具体提供方（如 `session-persistence-jsonl` 或 `session-persistence-sqlite`）。

### 最小配置

`@game-agent/session-persistence` 导出抽象 `SessionPersistence` 基类（`ctx.sessionPersistence`）与存储契约函数，本身不定义插件 `Config` 字段（`config: {}`）：

```ts
import SessionPersistence from '@game-agent/session-persistence'

export default class CustomPersistence extends SessionPersistence {
  // Implement create, open, list, stat, and remove/ownership semantics
}
```

服务方法定义见 [`src/index.ts`](src/index.ts)，`SessionHandle` 见 [`src/handle.ts`](src/handle.ts)，错误码集合见 [`src/errors.ts`](src/errors.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

将序列连续性校验（`assertContiguous`）、ID 合法性校验（`assertStoredId`）、版本拒绝文案（`sessionFormatVersionRefusal`）以及批量写入物化（`materializeAppendBatch`、`materializeCreateHeader`）收敛在 `storage-contract.ts`，保证了 JSONL 与 SQLite 后端在输入验证和故障分类上表现完全一致。不透明 `SessionPersistenceRevision` 令牌则让投影缓存能低成本判定底层是否发生变更。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 抽象 `SessionPersistence` 服务（`ctx.sessionPersistence`）与公共导出 |
| [`src/handle.ts`](src/handle.ts) | 打开会话句柄 `SessionHandle` 的读、追加与刷盘契约 |
| [`src/storage-contract.ts`](src/storage-contract.ts) | 共享的连续性断言、事件白名单校验与批量物化逻辑 |
| [`src/errors.ts`](src/errors.ts) | `SessionPersistenceNotFoundError`、`SessionOwnershipLostError`、`SessionFormatUnsupportedError` 等错误类 |
| [`src/revision.ts`](src/revision.ts) | 轻量修订版本令牌 `SessionPersistenceRevision` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话格式、持久化与投影包组概览。
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.zh.md) — 默认基于 JSONL 文件的持久化后端。
- [`@game-agent/session-persistence-sqlite`](../session-persistence-sqlite/README.zh.md) — 基于 SQLite 事件帧的持久化后端。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-persistence` 仅约束事件日志存储与句柄生命周期，不引入系统提示词或模型工具。

#### KV Cache 影响

本包只定义持久层服务契约，对模型提示词前缀与 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

存储抽象层坚持严格 fail-closed 边界与单一活跃写者约定：

- 自身为抽象服务接口，未挂载具体存储后端前 `ctx.sessionPersistence` 处于未实现状态。
- 遇到未知未来版本或序号断层的存储日志会显式抛出 `SessionFormatUnsupportedError` 或 `SessionPersistenceCorruptionError`，绝不跳过损坏记录继续运行。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
