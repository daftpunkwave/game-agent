---
description: "内置 @vscode/ripgrep 可执行路径解析、强制 --no-config 的子进程启动与支持提前终止的流式 UTF-8 行消费。"
kind: "package-library"
---

# @game-agent/util-ripgrep

[English](README.md) | 中文

## 概述

`@game-agent/util-ripgrep` 负责解析内置 `ripgrep` 可执行文件（`resolveRgPath`），通过组合的 `SubprocessRuntime` 自动前置 `--no-config` 启动子进程（`spawnRipgrep`），并以流式方式逐条消费 UTF-8 输出且支持提前终止（`readRipgrepLines`）。它会优先检查单文件打包产物旁的 `-rg` 伴生可执行文件，并在 Electron 下将 `.asar` 映射为 `.asar.unpacked`，绝不回退至系统环境变量中的外部可执行文件。当 `onLine` 返回 `false` 时，函数会立即终止子进程并等待流与进程完全停稳（quiescence）后再返回。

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

当需要通过 `@game-agent/subprocess` 运行随包分发的 `rg` 二进制文件来执行受界文本或文件检索时（由 `@game-agent/api-workspace-files` 与 `@game-agent/tool-fs-search` 消费），选用 `@game-agent/util-ripgrep`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

调用 `spawnRipgrep(subprocess, spec)` 启动 `rg`，再通过 `readRipgrepLines(handle, separator, onLine)` 流式消费标准输出记录。完整约定见 [`src/index.ts`](src/index.ts)。

```ts
import { readRipgrepLines, spawnRipgrep } from '@game-agent/util-ripgrep'

const handle = await spawnRipgrep(subprocess, { cwd: '/workspace', argv: ['--files', '--null'], stdio: 'pipe' })
const { outcome, stopped } = await readRipgrepLines(handle, '\0', (filePath) => {
  matches.push(filePath)
  return matches.length < 100
})
```

若 `handle.stdout` 缺失（会先终止子进程）或子进程失败，`readRipgrepLines` 将抛出拒绝；退出码语义归类与取消处理仍由调用方负责。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明二进制路径解析、配置隔离与流清理机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`resolveRgPath` 在单进程内缓存一次懒解析 Promise：若 `'pkg' in process` 且存在 `<execDir>/<name>-rg.exe`（Windows）或 `${process.execPath}-rg`，则直接选用该伴生文件；否则动态导入 `@vscode/ripgrep`，并在 Electron 环境下将 `.asar` 路径段改写为 `.asar.unpacked`。`spawnRipgrep` 在 `spec.argv` 前固定插入 `[executable, '--no-config', ...spec.argv]`，防止用户环境配置文件注入预处理器。`readRipgrepLines` 将管道 stdout 设为 UTF-8 解码并按 `'\n'` 或 `'\0'` 切分记录；当 `onLine` 返回 `false` 时立即调用 `handle.terminate()`，并在 `finally` 中等待 `Promise.allSettled([reading, handle.done])` 与 `handle.waitForExit()` 收敛。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `resolveRgPath`、`spawnRipgrep`、`readRipgrepLines` 与 `RipgrepLinesResult` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 用于派生 `rg` 进程的 `SubprocessRuntime` 对等依赖（peer dependency）。
- [`@game-agent/tool-fs-search`](../../fs/tool-fs-search/README.zh.md) — 消费 `spawnRipgrep` 与 `readRipgrepLines` 的文件/内容检索工具。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-ripgrep` 仅负责解析并流式读取 ripgrep 子进程输出，不构造任何模型提示词、消息或工具 schema。

#### KV Cache 影响

无。`@game-agent/util-ripgrep` 不产生任何提示词内容或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于内置二进制隔离与 UTF-8 流式假设：

- **要求管道 stdout**：若 `handle.stdout` 为 `undefined`，`readRipgrepLines` 会终止子进程并抛出 `'ripgrep requires piped stdout'`。
- **UTF-8 解码替换**：路径或文件内容中的非 UTF-8 字节序列在流式解码后会变为 U+FFFD 替换字符。
- **不回退系统 `PATH`**：`resolveRgPath` 仅使用打包 `-rg` 伴生文件或 `@vscode/ripgrep`（且强制 `--no-config`），不会查找系统 `PATH` 中的 `rg`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
