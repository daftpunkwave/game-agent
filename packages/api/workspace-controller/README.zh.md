---
description: 为工作区排序、默认初始化与会话置顶暴露 Typert 命令与订阅流。
kind: package-reference
---

# Workspace Controller

[English](README.md) | 中文

## 概述

`@game-agent/api-workspace-controller` 注入 `remoteAccess`、`typert` 与 `workspaceRegistry`，挂载 `WorkspaceController`（`ctx.workspaceController`）与 `DirectoryPickerController`（`ctx.directoryPickerController`），处理工作区生命周期操作与变更流。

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

在需要管理多工作区状态或桌面目录选择的宿主服务器中挂载本插件。

```ts
import * as workspaceController from '@game-agent/api-workspace-controller'

app.plugin(workspaceController, {
  documentsLookupTimeoutMs: 10_000,
})
```

### 关键导出与服务

- `WorkspaceController`（`ctx.workspaceController`，命名空间 `'workspace'`）：暴露 `create`、`initializeDefault`、`rename`、`delete`、`insertBefore`、`insertSessionBefore`、`archiveSession`、`unarchiveSession`、`pinSession` 与 `unpinSession`。
- `DirectoryPickerController`（`ctx.directoryPickerController`）：封装宿主 `directoryPicker` 服务以响应文件夹选择请求。
- `./default-workspace`：默认工作区初始化与路径解析辅助函数。
- `Config`：`{ documentsDirectory?: string; documentsLookupTimeoutMs?: number }`（默认 `documentsLookupTimeoutMs = 10000`）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码结构</summary>

工作区命令、默认目录查询超时、订阅流投影以及目录选择分别实现于 [src/](src/) 下的独立模块。

- [src/index.ts](src/index.ts)：插件配置与 `WorkspaceController` 服务入口。
- [src/commands.ts](src/commands.ts)：工作区变更与会话排序命令处理器。
- [src/feed.ts](src/feed.ts)：实时工作区/会话流投影。
- [src/default-workspace.ts](src/default-workspace.ts)：通过 `./default-workspace` 导出的默认工作区初始化辅助函数。
- [src/default-directory.ts](src/default-directory.ts)：带超时保护的宿主文档目录查询。
- [src/directory-picker.ts](src/directory-picker.ts)：`DirectoryPickerController` Typert 桥接。
- [src/types.ts](src/types.ts)：共享请求与载荷类型（`./types`）。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [API 包组](../README.zh.md) — 控制器与网关包总览。
- [API 与 SDK 子系统](../../../docs/subsystems/api-and-sdk.zh.md) — Typert 命名空间约定。

-----

<a id="model-experience"></a>
## 模型体验

#### 模型看到什么

工作区与置顶会话用于组织客户端界面状态；模型仅在执行工作区作用域工具时感知最终激活的工作目录。

#### KV Cache 影响

本控制器在提示词组装之外运行，不产生额外的 KV cache 开销。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 当宿主文档目录查询阻塞时，默认目录解析会在 `documentsLookupTimeoutMs`（默认 `10000` 毫秒）后超时或回退。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关 Typert 命名空间约定，参见 [docs/subsystems/api-and-sdk.zh.md](../../../docs/subsystems/api-and-sdk.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
