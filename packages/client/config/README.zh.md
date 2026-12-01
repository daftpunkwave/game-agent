---
description: "宿主同步给浏览器或 Node 客户端的插件配置类型：SyncedConfig、SyncedConfigRef 与 ctx.config 查询声明。"
kind: "package-reference"
---

# @game-agent/client-config

[English](README.md) | 中文

## 概述

`@game-agent/client-config` 存放宿主同步给客户端的插件配置类型。插件只声明一次 `Config`；其客户端侧通过 `apply` 以 `SyncedConfig<C>` 形式接收顶层 `Volatile` 字段，每个字段都是只读的 `SyncedConfigRef`，且读取结果可能为 `undefined`。本包还声明了 `ctx.config`（`SyncedConfigService`），用于读取其他包的同步配置。宿主侧与客户端侧各导出一个不注册任何内容的 `apply`。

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

编写需要读取宿主同步配置的插件客户端侧时，导入本包的类型即可。

### 何时选择

插件客户端侧需要读取实时宿主配置时选择本包，例如 [`@game-agent/client-connection`](../connection/README.zh.md) 的 `./client` 入口就通过它读取 `recovery` 重连时序。宿主从不发送标记为 `role('secret')` 的字段，因此凭据始终留在宿主侧。

### 最小配置

本包没有配置项，挂载后也不注册任何内容；客户端侧只需导入其类型：

```ts
import type { Context } from '@game-agent/kernel'
import type { SyncedConfig } from '@game-agent/client-config/types'
import type { ConnectionConfig } from '../types.ts'

export function apply(ctx: Context, config: SyncedConfig<ConnectionConfig>): void {
  const recovery = config.recovery.get() // undefined when the host did not send the field
}
```

| 入口 | 内容 |
|---|---|
| `.` | 从 `./types` 重新导出的类型与宿主侧 `apply` |
| `./types` | `SyncedConfig`、`SyncedConfigRef`、`SyncedConfigValues`、`SyncedConfigService` 与 `ctx.config` 声明 |
| `./client` | 同一组类型与客户端侧 `apply` |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`SyncedConfig<C>` 是一个映射类型：它保留 `C` 中类型为 `Volatile<V>` 的顶层字段，并把每个字段映射为 `SyncedConfigRef<V | undefined>`。一个 ref 同时具备 `Volatile.get()` 与 [`@game-agent/client-store`](../store/README.zh.md) 的 `ObservableSnapshot` 契约，因此插件可以把它交给订阅快照的代码。其快照在值变化前保持同一引用，一次更新中所有变化的字段都会在任何订阅者运行前写入，且 ref 不提供写操作。全部导入均为纯类型导入，因此本包没有运行时依赖。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/types.ts`](src/types.ts) | `SyncedConfig`、`SyncedConfigRef`、`SyncedConfigValues`、`SyncedConfigService` 与 `ctx.config` 声明 |
| [`src/index.ts`](src/index.ts) | 宿主侧：类型重新导出与不注册任何内容的 `apply` |
| [`src/client/index.ts`](src/client/index.ts) | 客户端侧：类型重新导出与不注册任何内容的 `apply` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`client/`](../README.zh.md) — 客户端连接、存储与上传包分组总览。
- [`@game-agent/client-store`](../store/README.zh.md) — 同步字段所实现的 `ObservableSnapshot` 契约。
- [`@game-agent/client-connection`](../connection/README.zh.md) — 通过 `SyncedConfig` 读取同步的 `recovery` 重连时序。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/client-config` 只声明客户端配置的 TypeScript 类型，从不进入模型提示词或工具。

#### KV Cache 影响

这些类型在编译期即被擦除，不向模型上下文贡献任何内容，因此对 KV Cache 无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

本包只定义类型：

- 实现这些类型并提供 `ctx.config` 的运行时（源码中提到的 `@game-agent/client-modules`）不在本仓库中；两个 `apply` 都不注册任何内容。
- 每个同步字段都可能读到 `undefined`：宿主从不发送 `role('secret')` 字段，会保留无法投影的字段不发送，且可能发送与当前客户端代码不匹配的宿主构建版本的值。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
