---
description: 通过 Typert 提供受限的工作区文件读取、目录列举、ripgrep 搜索与变更追踪。
kind: package-reference
---

# Workspace Files

[English](README.md) | 中文

## 概述

`@game-agent/api-workspace-files` 挂载 `WorkspaceFiles`（`ctx.workspaceFiles`），使界面客户端与远程调用方能够在 `sandboxPolicy` 限制内安全读取受限文本/二进制文件、通过 ripgrep 搜索仓库、列举目录条目并检查工作区变更。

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

挂载 `WorkspaceFiles`，并按客户端视图与延迟要求配置大小和条目上限。

```ts
import * as workspaceFiles from '@game-agent/api-workspace-files'

app.plugin(workspaceFiles, {
  maxBytes: 2 * 1024 * 1024,
  maxFileBytes: 32 * 1024 * 1024,
  maxLines: 5000,
  maxEntries: 2000,
})
```

### 关键导出与服务

- `WorkspaceFiles`（`ctx.workspaceFiles`）：通过 Typert 暴露由 `WorkspaceFileScope` 参数化的 `scopeOf`、`read`、`readBytes`、`stat`、`list`、`search` 与 `changes`。
- `Config`：限制文本读取（`maxBytes = 2 MiB`、`maxLines = 5000`）、二进制读取（`maxFileBytes = 32 MiB`）、目录列举（`maxEntries = 2000`）与 `search` 选项。
- `./types`：共享作用域、读取/搜索结果与变更摘要类型。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码结构</summary>

读取/状态/列举处理器位于 [src/index.ts](src/index.ts)，ripgrep 搜索通过 [src/search.ts](src/search.ts) 运行，工作区变更检测位于 [src/changes.ts](src/changes.ts)。

- [src/index.ts](src/index.ts)：`WorkspaceFiles` 服务、边界约束与文件读取/列举/状态处理器。
- [src/search.ts](src/search.ts)：由 `@game-agent/util-ripgrep` 驱动的仓库文本搜索。
- [src/changes.ts](src/changes.ts)：工作区作用域内的变更文件检查。
- [src/types.ts](src/types.ts)：共享 `WorkspaceFileScope` 与 API 载荷类型（`./types`）。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [API 包组](../README.zh.md) — 控制器与网关包总览。
- [API 与 SDK 子系统](../../../docs/subsystems/api-and-sdk.zh.md) — 边界与 Typert 约定。

-----

<a id="model-experience"></a>
## 模型体验

#### 模型看到什么

`WorkspaceFiles` 服务于模型轮次之外的界面/客户端 RPC 查询；智能体工具直接通过 `fs` 与 `shell` 工具包操作文件。

#### KV Cache 影响

本服务不向模型提示词注入内容，保持 KV cache 稳定性不变。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 文本读取受限于 `maxBytes`（`2 MiB`）或 `maxLines`（`5000`），二进制读取上限为 `maxFileBytes`（`32 MiB`），目录列举上限为 `maxEntries`（`2000`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关边界与 Typert 约定，参见 [docs/subsystems/api-and-sdk.zh.md](../../../docs/subsystems/api-and-sdk.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
