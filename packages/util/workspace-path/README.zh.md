---
description: "浏览器安全的 POSIX/Windows 工作区路径辅助、game-agent-resource://file/ URI 语法与鉴权文件媒体地址构造。"
kind: "package-library"
---

# @game-agent/util-workspace-path

[English](README.md) | 中文

## 概述

`@game-agent/util-workspace-path` 提供不依赖 Node.js `node:path` 或文件系统访问的浏览器安全工作区路径、展示与资源地址辅助函数。它支持识别 POSIX、Windows 盘符与 UNC 路径（`isAbsoluteWorkspacePath`），基于会话 `cwd` 拼接相对路径（`resolveWorkspacePath`），格式化展示标签（`abbreviateHomePath`、`workspaceTitleOf`、`pathPartsOf`、`relativizeToCwd`），构造鉴权媒体路由 URL（`fileMediaUrl`），以及编码或解析 `game-agent-resource://file/…` URI（`sessionFileAddress`、`absoluteFileAddress`、`parseFileAddress`、`fileAddressFor`）。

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

当客户端、侧边栏或共享资源模型代码需要在浏览器环境中规范化 POSIX 或 Windows 路径、缩短工作区展示路径或编解码 `game-agent-resource://file/…` URI 时，选用 `@game-agent/util-workspace-path`。本包为纯字符串工具库，不提供 kernel（插件内核）插件接口。

### 入口点

直接调用路径辅助或资源 URI 构造函数，无需触碰任何文件系统。全部导出函数见 [`src/index.ts`](src/index.ts) 与 [`src/file-address.ts`](src/file-address.ts)。

```ts
import { fileAddressFor, parseFileAddress, resolveWorkspacePath } from '@game-agent/util-workspace-path'

const full = resolveWorkspacePath('C:\\repo', './src/app.ts') // 'C:\\repo\\src/app.ts'
const uri = fileAddressFor('sess_1', '/repo', './src/app.ts') // 'game-agent-resource://file/session/sess_1/%2Frepo%2Fsrc%2Fapp.ts'
const parsed = parseFileAddress(uri) // { scope: 'session', sessionId: 'sess_1', path: '/repo/src/app.ts' }
```

遇到非 `game-agent-resource://file/` 字符串、未知作用域、空路径或畸形百分号转义时，`parseFileAddress` 返回 `undefined`；遇到不支持的基底协议、非绝对路径、UNC 路径或控制字符时，`fileMediaUrl` 返回 `undefined`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明跨平台路径规则与资源 URI 语法；公共约定见[使用本包](#use-this-package)。

### 设计概念

`src/index.ts` 在字符串层面同时处理 `/` 与 `\` 分隔符，使浏览器客户端能够准确切分并相对化 Windows 宿主路径：`abbreviateHomePath` 仅缩写 POSIX 主目录前缀，`resolveWorkspacePath` 在 `cwd` 为含反斜杠的 Windows 路径时沿用 `\`，`fileMediaUrl` 基于 `http:`、`https:` 或 `game-agent-app://app/` 生成 `api/file?path=…` 地址并拦截 `//`/`\\` UNC 路径与 ASCII 控制字符。`src/file-address.ts` 定义 `FileAddress` 的两种作用域：`session`（`game-agent-resource://file/session/<sessionId>/<path>`）与 `absolute`（`game-agent-resource://file/absolute/<path>`），按路径段执行 URI 组件编码，同时保留 Windows 盘符中的字面量 `:`，并为 UNC 路径保留一个空前导段。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 工作区路径分类、拼接、展示缩写、`fileAddressFor`、`fileMediaUrl` 与重导出 |
| [`src/file-address.ts`](src/file-address.ts) | `FileAddress`、`sessionFileAddress`、`absoluteFileAddress` 与 `parseFileAddress` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/home-paths`](../home-paths/README.zh.md) — Node.js 宿主机用户数据路径解析与 `realpath` 规范化工具。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-workspace-path` 仅处理面向客户端的工作区路径与资源 URI，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/util-workspace-path` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于不访问文件系统的纯字符串操作边界：

- **不折叠 `.` / `..` 也不解析符号链接**：`parseFileAddress` 与 `resolveWorkspacePath` 仅剥离前导 `./`，不会化简 `..` 路径段或查询文件系统。
- **主目录缩写仅支持 POSIX 路径**：即使 `home` 匹配，`abbreviateHomePath` 也会原样保留 Windows 盘符与 UNC 路径。
- **`fileMediaUrl` 拒绝 UNC 路径**：以 `//` 或 `\\` 开头的路径在 `fileMediaUrl` 中返回 `undefined`，避免通过媒体路由触发远程 SMB 访问。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
