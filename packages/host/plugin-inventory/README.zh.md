---
description: "通过 Typert Remote 只读投影实时 Kernel Loader 条目与预设插件分组的诊断服务（PluginInventoryGateway）。"
kind: "package-reference"
---

# @game-agent/host-plugin-inventory

[English](README.md) | 中文

## 概述

`@game-agent/host-plugin-inventory` 将运行中的 `ctx.loader` 插件条目与可选代理预设元数据聚合为只读的 `PluginInventorySnapshot`。它通过 `./typert` 与 `./remote` 暴露 `PluginInventoryGateway`，配合客户端安全类型 `./types` 让管理控制台或 Web 界面只读查看插件 fiber 状态与启用情况。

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

当 Web 界面或诊断工具需要只读拉取活跃 Loader 插件状态快照（`list()`）时，选用 `@game-agent/host-plugin-inventory`。若需要持久化编辑配置或触发重载，请改用 [`@game-agent/config-editor`](../../boot/config-editor/README.zh.md)。

### 最小配置

`@game-agent/host-plugin-inventory` 导出 `PluginInventoryGateway`（`inject = ['loader']`），无需插件 `Config` 配置（`config: {}`），挂载时可由 [`@game-agent/typert-loader`](../../typert/loader/README.zh.md) 自动暴露远程方法：

```ts
import PluginInventoryGateway, { readPluginInventory } from '@game-agent/host-plugin-inventory'

ctx.plugin(PluginInventoryGateway)
const snapshot = readPluginInventory(ctx)
```

`list()` 与 `readPluginInventory` 见 [`src/index.ts`](src/index.ts)，`PluginInventorySnapshot` 定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`readPluginInventory` 遍历 `ctx.loader.entries()`，将条目 ID（`pluginEntryId`）、本地化元数据与 `FiberState` 阶段映射为 `PluginInventoryEntry`，并在检测到 `@game-agent/agent-preset-registry` 时叠加预设插件分组。`PluginInventoryGateway` 将其封装为只读 Typert 远程 `list()` 方法，供浏览器通过 `@game-agent/api-remote-gateway` 拉取。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PluginInventoryGateway` 远程服务（`list()`）与 `readPluginInventory` 快照构造 |
| [`src/types.ts`](src/types.ts) | `PluginEntryId`、`PluginFiberPhase`、`PluginInventoryEntry` 与 `PluginInventorySnapshot`（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`host/`](../README.zh.md) — Web 宿主服务包组概览。
- [`@game-agent/kernel-loader`](../../kernel/loader/README.zh.md) — 盘点数据源 `ctx.loader`。
- [`@game-agent/typert-loader`](../../typert/loader/README.zh.md) — 在挂载时自动注册 `./typert` / `./remote` 贡献。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/host-plugin-inventory` 仅向界面提供只读插件状态投影，不介入提示词或工具列表。

#### KV Cache 影响

本包不生成或修改任何模型消息，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

当前快照聚焦静态只读查询，不包含写操作或主动推送：

- 仅提供只读 `list()` 查询，不承担配置写入或热重载职责（相关能力归 `config-editor` 与 `hmr`）。
- 强制依赖 `ctx.loader`；预设分组视图仅当 `@game-agent/agent-preset-registry` 同时挂载时才会填充。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
