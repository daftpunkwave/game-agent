---
description: "抽象 ctx.fs FileSystem Service Definition、不透明目标与版本令牌、fs/* 观测事件及 FsError 错误码。"
kind: "package-reference"
---

# @game-agent/fs

[English](README.md) | 中文

## 概述

`@game-agent/fs` 定义了抽象的 `FileSystem` 内核服务（`ctx.fs`），将文件系统工具和观测策略与具体存储提供方解耦。它规定了目标解析（`resolve`、`lstat`、`stat`）、文本与字节读取（`readText`、`streamText`、`readBytes`、`readByteRange`）、目录列举（`listDir`）、原子变更（`writeText`、`editText`、`patchText`、`deleteFile`、`moveFile`）、可选 `watch()`、`fs/*` 内核事件与 `FS_ERROR_CODES`。运行时需挂载诸如 `@game-agent/fs-local` 或 `@game-agent/fs-sandbox` 的具体提供方以提供 `ctx.fs`。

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

在实现 `FileSystem` 提供方、从工具调用 `ctx.fs` 或监听 `fs/*` 观测与意图事件时依赖 `@game-agent/fs`。

### 何时选用

在工具套件（`@game-agent/tool-fs`、`@game-agent/tool-str-replace-editor`）、策略插件（`@game-agent/fs-observation-policy`）与后端（`@game-agent/fs-local`、`@game-agent/fs-sandbox`）之间需要共享约定边界时使用 `@game-agent/fs`。运行时 profile 应挂载具体后端，而不是单独挂载此抽象基类。

### 最小配置

`@game-agent/fs` 导出抽象 `Service` 子类（`super(ctx, 'fs')`），自身不带插件 `Config`。具体提供方继承 `FileSystem` 并实现抽象方法：

```ts
import type { Context } from '@game-agent/kernel'
import FileSystem, { FsTargetKey, type FsTarget } from '@game-agent/fs'

export class CustomFileSystem extends FileSystem {
  constructor(ctx: Context) {
    super(ctx)
  }

  async resolve(path: string): Promise<FsTarget> {
    return { targetKey: FsTargetKey(path), displayPath: path }
  }
}
```

全部 16 个 `FS_ERROR_CODES`、结果约定与 `fsErrorFromErrno()` 见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts) 与 [`src/errno.ts`](src/errno.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **不透明标识与新鲜度**：`FsTargetKey` 与 `FsVersion` 均为品牌化不透明字符串，确保消费方不会解析后端键或伪造版本号；`resolve()` 将别名映射到同一个 `targetKey`，而 `lstat()` 在不跟随末级符号链接的前提下探测路径元数据。
- **单槽意图瀑布流**：`Context` 将 `'fs/write-intent'`、`'fs/edit-intent'` 与 `'fs/delete-intent'` 声明为 waterfall（瀑布式事件），首个返回意图或版本的监听器接管守卫；`'fs/observed'` 则同步发射存在或缺失记录。
- **有界 diff 基准与分步移动结果**：`FsWriteOutcome`、`FsDeleteOutcome` 与 `FsMoveOutcome` 携带按 LF 规范化的有界 `before`/`after` 文本（不可用时为 `null`），并在移动已发布目标但删除源失败时返回 `sourceDeleted: false` 与 `sourceFailure`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `FileSystem` 抽象服务、`Context.fs` 类型扩展与 `fs/*` 事件声明 |
| [`src/types.ts`](src/types.ts) | `FsTarget`、`FsInfo`、`FsPathInfo`、`FsWriteIntent`、结果类型、`FS_ERROR_CODES` 与 `FsError` |
| [`src/errno.ts`](src/errno.ts) | `fsErrorFromErrno()`，将 Node/POSIX `errno` 映射为 `FsError` 错误码 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `fs/` 分组中的所有包。
- [`@game-agent/fs-local`](../fs-local/README.zh.md) — `FileSystem` 的本地宿主机文件系统实现。
- [`@game-agent/fs-sandbox`](../fs-sandbox/README.zh.md) — 围绕 `LocalFileSystem` 的写入围栏封装。
- [`@game-agent/fs-observation-policy`](../fs-observation-policy/README.zh.md) — 强制先读后改守卫的 `fs/*` 事件监听器。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-fs`、`@game-agent/tool-str-replace-editor` 与 `@game-agent/fs-observation-policy` 将 `FsError` 错误码、`displayPath` 形式与变更结果约定透传给模型工具；本包自身不直接注册工具或系统提示词段。

#### KV Cache 影响

自身无直接影响；`@game-agent/fs` 不引入系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 中核实：

- 仅提供抽象 `FileSystem` 服务类；运行时必须挂载诸如 `@game-agent/fs-local` 或 `@game-agent/fs-sandbox` 的具体提供方才能获得 `ctx.fs`。
- 除非具体提供方覆写，否则默认 `watch()` 会以 `FS_IO_ERROR` 拒绝，默认 `processPathFromHostPath()` 返回 `undefined`。
- `sandboxMode` 默认为 `undefined`，因此写入围栏与 `FS_SANDBOX_DENIED` 强制检查必须由 `@game-agent/fs-sandbox` 等沙箱提供方提供。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
