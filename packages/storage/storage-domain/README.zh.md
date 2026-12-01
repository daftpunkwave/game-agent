---
description: "域数据形式（ctx.storage.domain / ctx.storageDomain），提供经 Zod 校验的 KV 表与全局单例、单域串行写链、后端路由及 domain/changed 事件。"
kind: "package-reference"
---

# `@game-agent/storage-domain`

[English](README.md) | 中文

## 概述

`@game-agent/storage-domain` 在 `ctx.storage.domain` 与 `ctx.storageDomain` 上挂载 `DomainFacility`，为各业务域提供构建在 `@game-agent/storage` 后端之上、受 schema 校验且发送变更事件的 KV 存储。调用方通过 `defineDomain` 与 `domainTable` 以 Zod schema 声明域规格。`open(spec)` 在打开时校验存储记录，从内存同步响应读取，将所有 `put`、`update`、`delete`、`deleteMany` 与 `global.set` 排入单域写链串行执行，等待后端落盘后再更新内存并触发 `domain/changed`。`Config.backend` 为必填项，且同一域名同时仅允许一个打开句柄（handle）。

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

在挂载 `@game-agent/storage` 与所配置的后端（`json` 或 `sqlite`）之后挂载 `storage-domain`，随后使用 `defineDomain` 声明域规格并通过 `ctx.storageDomain.open(spec)` 打开句柄（在消费方的 `ctx.effect` 释放钩子中调用 `close()`）。

<a id="when-to-choose-it"></a>
### 何时选用

所有应用与服务级 KV 状态均应选用 `@game-agent/storage-domain`，不要直接操作 `ctx.storage.backend`。仅追加的会话事件日志请使用 `@game-agent/session-persistence`，不要使用本包。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；[`src/index.ts`](src/index.ts) 中 `backend` 为必填字段且无默认值：

```yaml
- id: storage-domain
  name: '@game-agent/storage-domain'
  config:
    backend: json
    routes: {}
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `backend` | `string` | 必填 | 未出现在 `routes` 中的域默认使用的后端名称 |
| `routes` | `Record<string, string>` | `{}` | 可选的按域名覆盖路由映射（`domainName -> backendName`） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`apply(ctx, config)` 从 `config.backend` 与 `config.routes` 提取所有唯一后端名，通过 `ctx.inject` 等待各 `storageBackendServiceKey(name)` 就绪，然后通过 `ctx.storage.mount('domain', facility)` 挂载 `DomainFacility` 并提供 `ctx.storageDomain`。在 `src/spec.ts` 中，`defineDomain` 按 `UNIT_NAME_RE` 校验域名与表名，并禁止全局 schema 接受 `null`（后端将 `null` 作为“从未写入”哨兵值）。调用 `open(spec)` 时，`DomainFacility` 预占域名（防重入 `already-open`）、打开对应 `kv` 单元、逐条执行 Zod 校验（若配置 `invalidRecords === 'backup-and-skip'` 且单元提供 `backupRecord` 则移出并跳过损坏记录），并构造 `DomainImpl`（`src/domain.ts`）。所有写入均排入 `DomainImpl.chain`，确保先完成后端持久化再更新内存和发送 `domain/changed`；一旦后端报告 `unknown-state`，该域进入隔离状态，在调用 `close()` 前拒绝所有读写。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`DomainFacility`（`ctx.storageDomain` / `ctx.storage.domain`）与 `apply` |
| [`src/domain.ts`](src/domain.ts) | `DomainImpl`、`KvTable`、`DomainGlobal`、单域写链与 `unknown-state` 隔离机制 |
| [`src/spec.ts`](src/spec.ts) | `defineDomain`、`domainTable`、`descriptorOf` 与类型投影辅助 |
| [`src/events.ts`](src/events.ts) | `DomainChanged` 联合类型与 `'domain/changed'` kernel（插件内核）事件声明 |
| [`src/error.ts`](src/error.ts) | `DomainErrorCode`、`InvalidRecordDetail` 与 `DomainError` |
| [`locale/en.json`](locale/en.json) | 英文服务元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文服务元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/storage`](../storage/README.zh.md) — 存储中枢（`ctx.storage`）、`KvUnit` 与 `StorageError`。
- [`@game-agent/storage-json`](../storage-json/README.zh.md) — 支持 `per-record` 模式 `backupRecord` 的 `'json'` 后端。
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.zh.md) — 单库多表 KV 存储后端 `'sqlite'`。
- [`@game-agent/workspace`](../../workspace/workspace/README.zh.md) — 声明 `workspaceDomainSpec` 的典型消费方。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`storage-domain` 在模型提示词、工具与会话表面之外管理宿主侧 KV 状态与 `domain/changed` 通知。

#### KV Cache 影响

域状态读写与 `domain/changed` 事件仅发生在宿主存储层，对模型提示词与 KV Cache 状态无影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/spec.ts`](src/spec.ts) 与 [`src/domain.ts`](src/domain.ts) 源码核验的当前边界：

- `Config.backend` 为必填项且无默认值；插件激活会等待 `backend` 与 `routes` 中提及的所有后端就绪其 `storageBackendServiceKey(name)`。
- 同一域名在单个设施上同一时刻仅允许打开一个 `Domain` 句柄（否则抛出 `already-open`），且 `defineDomain` 禁止全局单例 schema 接受 `null`。
- `invalidRecords: 'backup-and-skip'` 仅在底层 `KvUnit` 实现 `backupRecord` 时生效（仅 `per-record` JSON 布局支持，`single` JSON 与 SQLite 不支持）；损坏的 `global` 单例始终报错 `invalid-record`。
- 当后端写入失败并抛出 `StorageError('unknown-state')` 时，该打开域会进入隔离模式，在调用 `close()` 前拒绝一切同步读取与后续写入。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
