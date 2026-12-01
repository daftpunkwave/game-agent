---
description: "在宿主机文件系统上实现 ctx.fs 的 LocalFileSystem 提供方，具备 realpath 目标键、按目标串行锁与原子写入。"
kind: "package-reference"
---

# @game-agent/fs-local

[English](README.md) | 中文

## 概述

`@game-agent/fs-local` 直接在宿主机操作系统文件系统上实现 `ctx.fs`（`LocalFileSystem`）。它将符号链接与 `~` 前缀解析为规范 `targetKey` 标识，校验 UTF-8 文本并拒绝二进制内容，按目标键串行化并发变更，执行临时文件原子替换（Windows 下通过懒加载 `koffi` 保留 Win32 DACL），支持字面量编辑与 `@game-agent/fs-patch` hunk 应用，并提供 `chokidar` 文件监听。`LocalFileSystem` 不执行沙箱隔离（`sandboxMode` 为 `undefined`）；需要限制写入在工作区边界内时应挂载 `@game-agent/fs-sandbox`。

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

当 `ctx.fs` 需要直接访问宿主机文件系统且无需路径围栏限制时，挂载 `@game-agent/fs-local`。

### 何时选用

在可信宿主机环境或作为 `@game-agent/fs-sandbox` 的基类时选用 `@game-agent/fs-local`。对于运行非可信模型路径的 agent（智能体）profile，应改用 `@game-agent/fs-sandbox`，将写入限制在可写根目录内。

### 最小配置

两个 `Config` 字段均带有默认值；设置 `cwd` 仅改变相对路径解析基准：

```yaml
- id: fs
  name: '@game-agent/fs-local'
  config:
    cwd: !!js process.cwd()
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `cwd` | `string` | `process.cwd()` | 相对路径解析基准目录（并非沙箱围栏边界）。 |
| `diffBasisMaxBytes` | `number` | `10485760`（10 MiB） | 覆盖写 diff 单侧（`before`/`after`）的排他 UTF-8 字节上限；必须为不超过 Node.js 缓冲区/字符串上限的正安全整数。 |

`LocalFileSystem`、`FsIoInternals` 与原子发布细节见 [`src/index.ts`](src/index.ts) 与 [`src/fsio.ts`](src/fsio.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **规范标识与别名归一**：`resolveLocalTarget` 展开 `~` 前缀，相对 `cwd` 解析路径，并对最深已存在祖先执行 realpath，将规范路径作为 `targetKey`，使硬链接或符号链接别名共享版本守卫与写入锁。
- **词法序多键加锁**：`withLock` 与 `withLocks` 按码元词法顺序串联各 `targetKey` 的尾部 Promise，使单文件并发写入与双目标移动操作按确定性顺序执行且不发生死锁。
- **原子写入与换行符保真**：`writeFileAtomic` 先创建独占临时文件再原子重命名或替换（Windows 下通过 [`src/win32.ts`](src/win32.ts) 调用 `replaceFileWin32` 并复制 DACL）；`editText` 与 `patchText` 在磁盘上保留原 CRLF/LF 换行风格，同时返回 LF 规范化的 diff 基准文本。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalFileSystem` 服务类、`Config` 模式、按目标锁及 `chokidar` `watch()` 实现 |
| [`src/fsio.ts`](src/fsio.ts) | 无内核依赖的本地文件 I/O、UTF-8 流式校验、二进制拒绝、字面量编辑与原子写入辅助函数 |
| [`src/win32.ts`](src/win32.ts) | 面向 Windows 原子替换的懒加载 `koffi` Win32 DACL 读写与 `ReplaceFileW` 辅助函数 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `fs-local` 与 `fs-sandbox` 等 `fs/` 分组包。
- [`@game-agent/fs`](../fs/README.zh.md) — `FileSystem` 约定、`FsTarget`/`FsVersion` 与 `FS_ERROR_CODES`。
- [`@game-agent/fs-sandbox`](../fs-sandbox/README.zh.md) — 继承 `LocalFileSystem` 并增加按调用 `ctx.sandboxPolicy` 写入围栏。
- [`@game-agent/fs-patch`](../fs-patch/README.zh.md) — 供 `patchText` 与 `moveFile` 调用的纯函数 hunk 应用库。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-fs` 与 `@game-agent/tool-str-replace-editor` 向模型工具提供规范 `displayPath` 字符串、不透明 `FsVersion` 令牌、LF 规范化的 `before`/`after` diff 基准以及 `FsError` 错误码。

#### KV Cache 影响

自身无直接影响；`@game-agent/fs-local` 不注册系统提示词段或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/fsio.ts`](src/fsio.ts) 中核实：

- 不执行任何沙箱隔离（`sandboxMode` 为 `undefined`）；`Config.cwd` 仅作为相对路径默认基准，只要宿主机系统权限允许，绝对路径或 `..` 仍可读写任意位置。
- 当覆盖内容或已有文件字节达到 `diffBasisMaxBytes`（或原文件为二进制/非 UTF-8）时，`writeText()` 与 `deleteFile()` 会返回 `before: null`，而不会无界缓存 diff。
- 多目标 `moveFile()` 先发布目标再删除源文件；若目标写入成功后删源失败，会返回 `{ sourceDeleted: false, sourceFailure }`，不会回滚目标文件。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
