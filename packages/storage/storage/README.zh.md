---
description: "存储中枢服务（ctx.storage），定义命名后端注册表 BackendRegistry、StorageForms 挂载表、KvFacet/KvUnit 约定与 StorageError 错误码。"
kind: "package-reference"
---

# `@game-agent/storage`

[English](README.md) | 中文

## 概述

`@game-agent/storage` 挂载 `Storage` 中枢服务（`ctx.storage`），将底层存储介质与面向消费方的数据形式解耦。后端通过 `ctx.storage.backend`（`BackendRegistry`）按名称注册并提供 `storageBackendServiceKey(name)` 生命周期服务，而数据形式设施挂载到 `ctx.storage.mount(form, facility)`（如 `ctx.storage.domain`）。本包定义 `UNIT_NAME_RE`、`StorageError` 以及 `StorageBackend` / `KvFacet` / `KvUnit` 约定。中枢本身不执行任何 I/O，必须配合后端与数据形式插件才能读写数据。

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

将 `Storage` 与后端插件（`@game-agent/storage-json` 或 `@game-agent/storage-sqlite`）及数据形式（`@game-agent/storage-domain`）一同挂载，或在实现自定义 `StorageBackend` 时直接依赖本包。

<a id="when-to-choose-it"></a>
### 何时选用

当注册新的存储后端、声明新的 `StorageForms` 数据形式 seam 或按名称路由多个后端时选用本包。应用与业务域消费方应使用 [`@game-agent/storage-domain`](../storage-domain/README.zh.md)（`ctx.storageDomain` / `ctx.storage.domain`），不要直接操作 `KvUnit`。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载（或调用 `ctx.plugin(Storage)`）；[`src/index.ts`](src/index.ts) 未声明插件 `Config` schema：

```yaml
- id: storage
  name: '@game-agent/storage'
```

核心导出约定：

- `Storage`（`ctx.storage`）：提供 `backend`（`BackendRegistry`）、`mount(form, facility)`、`form(form)` 与 `domain` getter。
- `storageBackendServiceKey(name)`：生成 `storage.backend.<name>` 服务键，使数据形式能够通过 `ctx.inject` 等待具名后端就绪而不产生竞态。
- `UNIT_NAME_RE`（`/^[a-z][a-z0-9_]*$/`）：单元名与表名的允许格式，保证可直接用作文件名和 SQL 标识符。
- `StorageError`（`StorageErrorCode`）：`'backend-not-found' | 'form-not-mounted' | 'duplicate-backend' | 'duplicate-mount' | 'version-mismatch' | 'malformed-medium' | 'unknown-state' | 'closed'`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 与 `src/registry.ts` 中，`Storage` 维护两个受 effect 管理的映射表：`BackendRegistry`（`name -> StorageBackend`）与已挂载的 `StorageForms`（`form -> facility`）。销毁器均执行实例身份比对（`if (map.get(key) === instance)`），防止延迟触发的旧释放回调误删重载后的新实例；注销后关闭底层介质仍由后端插件自身负责。在 `src/backend.ts` 中，`StorageBackend` 声明可选能力面（`kv?: KvFacet`），`KvUnit` 定义了 `loadAll`、`putRecord`、`deleteRecord`、`deleteRecords`、可选 `backupRecord`、`setGlobal` 与 `close`，并针对部分批量删除失败规定了 `unknown-state` 隔离语义。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Storage` 服务（`ctx.storage`）、`StorageForms` 与 `storageBackendServiceKey` |
| [`src/registry.ts`](src/registry.ts) | 带过期销毁器保护的 `BackendRegistry`（`register`、`get`、`names`） |
| [`src/backend.ts`](src/backend.ts) | `UNIT_NAME_RE`、`StorageBackend`、`KvFacet`、`KvUnitDescriptor` 与 `KvUnit` 约定 |
| [`src/error.ts`](src/error.ts) | `StorageErrorCode` 与 `StorageError` |
| [`locale/en.json`](locale/en.json) | 英文服务元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文服务元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/storage-domain`](../storage-domain/README.zh.md) — 构建在 `ctx.storage` 之上的 `domain` 数据形式（`ctx.storage.domain`）。
- [`@game-agent/storage-json`](../storage-json/README.zh.md) — 注册名为 `'json'` 的 JSON 文件 `StorageBackend`。
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.zh.md) — 注册名为 `'sqlite'` 的 SQLite `StorageBackend`。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`Storage` 仅是后端与数据形式的内存注册中枢，从不向模型注入提示词、工具或 `SessionSurface` 节点。

#### KV Cache 影响

本包不构造或改动任何模型请求，对 KV Cache 状态无影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/backend.ts`](src/backend.ts) 与 [`src/registry.ts`](src/registry.ts) 源码核验的当前边界：

- `Storage` 本身不执行任何持久化 I/O；仅挂载中枢而不加载后端与数据形式插件时，不具备任何读写能力。
- 在对应形式尚未挂载前访问 `ctx.storage.domain` 或 `ctx.storage.form(...)` 会抛出 `StorageError('form-not-mounted')`。
- `StorageBackend` 当前仅定义可选的 `kv` 能力面（`KvFacet`），且 `KvUnit` 明确将并发写串行化责任交给上层调用方（如 `storage-domain`）而非在单元层排队。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
