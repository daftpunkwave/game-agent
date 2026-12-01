---
description: "在 LocalFileSystem 之上按调用执行 ctx.sandboxPolicy 写入围栏同时放行读取操作的 SandboxedFileSystem 提供方。"
kind: "package-reference"
---

# @game-agent/fs-sandbox

[English](README.md) | 中文

## 概述

`@game-agent/fs-sandbox` 通过将 `ctx.sandboxPolicy` 的按调用写入围栏叠加到 `@game-agent/fs-local` 上来实现 `ctx.fs`（`SandboxedFileSystem`）。读取、`stat`、目录列举与文件监听直接透传，而全部五种变更（`writeText`、`editText`、`patchText`、`deleteFile`、`moveFile`）均会校验解析后的 `SandboxExecutionPolicy`。`read-only` 下所有变更以 `FS_SANDBOX_DENIED` 拒绝；`workspace-write` 下目标必须规范化落入 `writableRoots(policy)`（工作区根目录、额外可写根目录与临时目录）；`danger-full-access` 则无围栏委托执行。本包是可信代码内的路径围栏，而非操作系统进程沙箱。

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

在需要让 `ctx.fs` 按每次调用强制写入围栏时，用 `@game-agent/fs-sandbox` 替换 `@game-agent/fs-local` 并配合 `@game-agent/sandbox-policy` 挂载。

### 何时选用

在要求 `ctx.fs` 变更遵守 `read-only` 或 `workspace-write` 沙箱模式的所有 agent（智能体）profile 中选用 `@game-agent/fs-sandbox`（例如 `@game-agent/base`）。仅当宿主机写入无需策略围栏时才改回 `@game-agent/fs-local`。

### 最小配置

`@game-agent/fs-sandbox` 原样复用 `@game-agent/fs-local` 的 `Config`（`cwd`、`diffBasisMaxBytes`）；默认沙箱模式与根目录均由 `ctx.sandboxPolicy` 提供：

```yaml
- id: fs-sandbox
  name: '@game-agent/fs-sandbox'
  config:
    cwd: !!js process.cwd()
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `cwd` | `string` | `process.cwd()` | 继承的相对路径解析基准（围栏边界取自 `ctx.sandboxPolicy`，而非 `cwd`）。 |
| `diffBasisMaxBytes` | `number` | `10485760`（10 MiB） | 继承的覆盖写 diff 单侧（`before`/`after`）排他 UTF-8 字节上限。 |

`SandboxedFileSystem` 与 `isPathUnder()` 见 [`src/index.ts`](src/index.ts) 与 [`src/containment.ts`](src/containment.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **变更前重新规范化**：`checkedTarget()` 解析 `policy ?? this.ctx.sandboxPolicy.resolve()`。在 `workspace-write` 模式下，它会在实际变更前立即重新调用 `this.resolve(target.displayPath)`，防止并发替换祖先符号链接绕过围栏，并将新解析出的 `FsTarget` 传给 `super.*`。
- **兼容 Windows 别名的包含校验**：[`src/containment.ts`](src/containment.ts) 对规范路径先走词法前缀快路径，遇到 Windows 8.3 短文件名或虚拟盘符等别名根目录时再回退到 `fs.promises.realpath` 与底层文件系统标识比对。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxedFileSystem` 子类（`inject = ['sandboxPolicy']`）、`sandboxMode` 访问器与 `checkedTarget()` |
| [`src/containment.ts`](src/containment.ts) | `isPathUnder()` 词法与文件系统标识包含校验 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比 `fs-sandbox` 与 `fs-local`、`fs-observation-policy`。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 解析 `SandboxExecutionPolicy` 与 `additionalWritableRoots`。
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.zh.md) — 提供 `writableRoots()` 与提权标记辅助函数。
- [`@game-agent/fs-local`](../fs-local/README.zh.md) — 提供继承的存储、锁与原子写入机制。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-fs` 与 `@game-agent/tool-str-replace-editor`，`SandboxedFileSystem.sandboxMode` 会触发 `tool-fs` 声明 `sandbox_permissions` / `justification` 参数，并在拒绝时由工具映射为 `[sandbox: ...]` 标记。

#### KV Cache 影响

自身无直接影响；`@game-agent/fs-sandbox` 不注册系统提示词，不过暴露 `sandboxMode` 会使 `tool-fs` 的变更工具 schema 静态包含提权参数。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/containment.ts`](src/containment.ts) 中核实：

- 仅拦截变更操作（`writeText`、`editText`、`patchText`、`deleteFile`、`moveFile`）；所有读取、`stat`、`lstat`、`listDir` 与 `watch` 均无围栏放行。
- `workspace-write` 除 `workspaceRoot` 与 `additionalWritableRoots` 外，也允许写入系统临时目录（`writableRoots(policy)` 包含 `/tmp` 与 `os.tmpdir()`）。
- `checkedTarget()` 可以缩窄但无法完全消除宿主机上 `resolve()` 与 `writeFileAtomic` 之间的 TOCTOU 竞态窗口；任意代码的内核级隔离需依赖 `@game-agent/bash-sandbox` 或 `@game-agent/pwsh-sandbox`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
