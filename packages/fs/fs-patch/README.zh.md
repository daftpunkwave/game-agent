---
description: "纯函数 Codex 风格补丁解析器（parsePatch）与带结构化匹配诊断的 LF 文本 hunk 更新器（applyHunks）。"
kind: "package-library"
---

# @game-agent/fs-patch

[English](README.md) | 中文

## 概述

`@game-agent/fs-patch` 负责解析 Codex 风格的多文件补丁信封（`*** Begin Patch` ... `*** End Patch`），并将有序 hunk 应用到 LF 规范化文本上，同时生成结构化匹配失败诊断。`@game-agent/fs-local` 在 `patchText()` 与 `moveFile()` 中调用 `applyHunks`，`@game-agent/tool-fs` 则在 `apply_patch` 中使用 `parsePatch` 与 `PatchParseError`。本包不执行任何文件系统或 Node.js I/O，路径解析、权限检查与原子提交均由调用方负责。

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

### 何时选用

当需要解析 `*** Add File` / `*** Delete File` / `*** Update File`（`*** Move to`）补丁文本，或在内存中将 `PatchHunk` 数组应用到 LF 文本而不直接操作磁盘时，选用 `@game-agent/fs-patch`。本包仅导出纯函数与类，不注册任何 kernel（插件内核）插件。

### 入口用法

使用 `parsePatch()` 解析补丁文本（语法错误时抛出携带 `lineNumber` 与诊断信息的 `PatchParseError`），随后通过 `applyHunks()` 应用每个更新操作的 `hunks`。完整约定见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

```ts
import { applyHunks, parsePatch } from '@game-agent/fs-patch'

const ops = parsePatch(rawPatchText)
for (const op of ops) {
  if (op.kind === 'update') {
    const result = applyHunks(originalLfText, op.hunks)
    if (!result.ok) throw new Error(`Line ${result.failure.hunkLineNumber} (${result.failure.stage})`)
  }
}
```

匹配失败时，`applyHunks()` 返回 `{ ok: false, failure }`（`HunkApplyFailure` 包含 `hunkLineNumber`、`stage`、`searchStart` 与 `pattern`），且不产出部分修改文本。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **严格信封解析**：[`src/parse.ts`](src/parse.ts) 移植自 OpenAI Codex `parser.rs` / `streaming_parser.rs`，按行拆分输入，校验 `*** Begin Patch` 与 `*** End Patch`（兼容外层 heredoc 包裹），并解析 `*** Add File:`、`*** Delete File:`、`*** Update File:`、可选 `*** Move to:`、`@@` 锚点、空格/`+`/`-` 行与 `*** End of File`。
- **顺序模糊行匹配**：[`src/apply.ts`](src/apply.ts) 移植自 `seek_sequence.rs` / `file_update.rs`，维护单调递增的 `lineIndex` 游标，先匹配 `@@` 上下文锚点，再依次尝试精确匹配、去首尾空白匹配与 Unicode 规范化匹配，必要时去除末尾空行哨兵重试，并将 `isEndOfFile` hunk 锚定到文件末尾。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共入口，重导出 `parsePatch`、`PatchParseError`、`applyHunks` 与类型定义 |
| [`src/parse.ts`](src/parse.ts) | Codex 格式补丁解析器与 `PatchParseError` |
| [`src/apply.ts`](src/apply.ts) | 顺序 LF 文本 hunk 匹配与更新器（`applyHunks`） |
| [`src/types.ts`](src/types.ts) | `PatchHunk`、`PatchOperation`、`HunkApplyFailure` 与 `ApplyHunksResult` 类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 展示 `fs-patch` 与 `fs-local`、`tool-fs` 的协作位置。
- [`@game-agent/tool-fs`](../tool-fs/README.zh.md) — 基于 `parsePatch()` 与 `ctx.fs` 暴露 `apply_patch` 工具。
- [`@game-agent/fs-local`](../fs-local/README.zh.md) — 在 `patchText()` 与 `moveFile()` 中调用 `applyHunks()`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-fs`（`apply_patch`）在工具参数中向模型暴露 `*** Begin Patch` 语法，并在语法或匹配失败时把 `PatchParseError` 或 `HunkApplyFailure` 诊断反馈给模型。

#### KV Cache 影响

自身无直接影响；`@game-agent/fs-patch` 不注册系统提示词或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/parse.ts`](src/parse.ts) 与 [`src/apply.ts`](src/apply.ts) 中核实：

- 仅支持 Codex 风格 `*** Begin Patch` / `*** End Patch` 语法；`parsePatch()` 会拒绝标准 unified diff（`diff --git`、`--- a/...`、`+++ b/...`）。
- `PatchOperation` 中的路径保持未解析的原始字符串；路径解析、沙箱围栏检查与换行符还原（`CRLF` 与 `LF`）由调用方负责。
- `applyHunks()` 仅在内存中按顺序处理 LF 规范化字符串；多文件顺序控制、预检模拟与部分失败报告由 `@game-agent/tool-fs` 负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
