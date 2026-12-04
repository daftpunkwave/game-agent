---
description: 通过 Typert 提供受限的工作区文件读取、目录列举、ripgrep 搜索与变更追踪。
kind: package-reference
---

# Workspace Files

[English](README.md) | 中文

## 概述

`@game-agent/api-workspace-files` 向远程客户端提供受限文本与二进制读取、目录列举、ripgrep 搜索和实时文件元数据。通过会话身份解析工作区根目录，不激活智能体。预览调用方要求内容、元数据和监听目标通过规范工作区包含检查，通用文件读取则保留所组合文件系统原有权限。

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

- `WorkspaceFiles`（`ctx.workspaceFiles`）：通过 Typert 暴露由头部派生 `WorkspaceFileScope` 参数化的 `read`、`readBytes`、`stat`、`statPreview`、`list`、`search`、`changes` 与 `changesPreview`。
- `Config`：限制文本读取（`maxBytes = 2 MiB`、`maxLines = 5000`）、二进制读取（`maxFileBytes = 32 MiB`）、目录列举（`maxEntries = 2000`）与 `search` 选项。
- `./types`：共享读取与搜索结果、读取选项和目标监听帧类型。

[文档预览](../../client/ui-sidebar-documentpreview/README.zh.md)在文本与字节读取时启用 `workspaceOnly: true`，通过 `statPreview` 读取元数据、`changesPreview` 观察文件；两者都拒绝会话工作区外的规范目标。相对字节资源先检查 `baseFile`，再解析目标。文件末段符号链接仍被拒绝，祖先目录链接则在包含检查前解析。不带该选项的通用 `read`、`readBytes` 与 `stat` 保留文件系统提供方的读取权限，包括其授权的工作区外文件。

浏览器文件提供方识别会话文件资源地址上的 `?workspaceOnly=1`，选择受限元数据和监听方法。受限资源与通用资源不共用观察流。每个流在最后一个订阅者或持有者释放后结束，重连时重新读取文件元数据，再发布实时状态。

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

- 文本页超过 `maxBytes`（`2 MiB`）时被拒绝，不静默截短；`maxLines`（`5000`）限制单页行数，EOF 单独报告。完整二进制读取上限为 `maxFileBytes`（`32 MiB`），目录列举超过 `maxEntries`（`2000`）时报告截断。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关边界与 Typert 约定，参见 [docs/subsystems/api-and-sdk.zh.md](../../../docs/subsystems/api-and-sdk.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
