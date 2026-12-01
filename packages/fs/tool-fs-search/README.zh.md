---
description: "通过 ctx.subprocess 启动内置 @vscode/ripgrep 二进制文件的面向模型 glob 与 grep 文件系统发现工具。"
kind: "package-reference"
---

# @game-agent/tool-fs-search

[English](README.md) | 中文

## 概述

`@game-agent/tool-fs-search` 基于随包安装的 `@vscode/ripgrep` 二进制文件注册面向模型的 `glob` 与 `grep` 搜索工具。两个工具不经由 `ctx.shell` 或 `ctx.fs`，而是通过 `ctx.subprocess` 直接使用纯 argv 向量启动 `rg`，从而杜绝 Shell 注入与参数歧义。`glob` 返回排除版本控制元数据目录且按修改时间排序的文件路径，`grep` 则解析 `rg --json` 输出并按文件分组返回带行号的匹配行；超限结果在挂载 `ctx.spillStore` 时会写入 spill 文件。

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

将 `@game-agent/tool-fs-search` 与 `tools`、`systemPrompt`、`subprocess` 和 `workingDirectory` 一同挂载，以向 agent（智能体）提供高速工作区搜索工具。

### 何时选用

在 `ctx.subprocess` 与 `ctx.fs` 共享同一工作区目录树的同主机 profile 中选用 `@game-agent/tool-fs-search`，使 `glob` 与 `grep` 返回的相对路径可直接交给 `read` 打开。若 `ctx.subprocess` 与 `ctx.fs` 运行在相互隔离的文件系统世界中，则不宜直接搭配使用。

### 最小配置

`Config` 中 `sampleOverCapGlobResults` 为必填布尔字段，其余限额与超时字段均带有默认值：

```yaml
- id: tool-fs-search
  name: '@game-agent/tool-fs-search'
  config:
    sampleOverCapGlobResults: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `sampleOverCapGlobResults` | `boolean` | （必填） | 为 `true` 时对超限 `glob` 结果跨顶层目录抽样；为 `false` 时保留按修改时间排在最前的路径。 |
| `globMaxResults` | `number` | `100` | 单次 `glob` 调用内联保留的最大路径数，超出部分写入 spill 文件。 |
| `grepMaxMatches` | `number` | `250` | 单次 `grep` 调用内联保留的最大匹配条数，超出部分写入 spill 文件。 |
| `grepMaxLineBytes` | `number` | `2000` | 单条匹配行预览的 UTF-8 边界字节上限。 |
| `searchMetaMaxBytes` | `number` | `65536` | 序列化 `presentationMeta` 搜索卡片的字节上限。 |
| `rawOutputMaxBytes` | `number` | `20000000` | 解析完整原始 `rg` stdout 的字节上限，超出则抛出 `SEARCH_RAW_OUTPUT_OVERFLOW`。 |
| `graceMs` | `number` | `3000` | 传递给 `ctx.subprocess` 的终止宽限期（毫秒，不超过 `MAX_TIMER_DELAY_MS`）。 |
| `stderrMaxBytes` | `number` | `65536` | `SEARCH_*` 错误消息中保留的 stderr 尾部诊断字节上限。 |
| `timeoutMs` | `number` | `30000` | 附加在 `ToolDefinition.timeoutMs` 上的协作式工具调用超时预算。 |

校验规则与 `SearchErrorCode` 定义见 [`src/index.ts`](src/index.ts)、[`src/glob.ts`](src/glob.ts)、[`src/grep.ts`](src/grep.ts) 与 [`src/search-core.ts`](src/search-core.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **纯 argv 启动 ripgrep**：`buildGlobCommand()`（`--files --sort=modified --no-ignore --hidden` 加上 `.git`、`.svn`、`.hg`、`.bzr`、`.jj`、`.sl` 的否定 glob 与简单目录前缀剪枝）和 `buildGrepCommand()`（`--json --regexp=...`）均将搜索根路径置于 `--` 之后，通过 `ctx.subprocess.spawn()` 调用 `@vscode/ripgrep`。
- **有界保留与格式化 spill**：`tools/post-execute` 钩子拦截超过 `globMaxResults` 或 `grepMaxMatches` 的直接调用，通过可选 `ctx.spillStore.saveText()` 保存完整格式化结果，并返回截断后的内联视图与 spill 路径。
- **搜索卡片元数据**：[`src/presentation.ts`](src/presentation.ts) 在 `searchMetaMaxBytes` 限制内投影 `SearchResultView`（`shape: 'paths'` 或 `'matches'`），防止持久化会话日志膨胀。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`），注册 `glob` 与 `grep` |
| [`src/glob.ts`](src/glob.ts) | `glob` 工具模式、`buildGlobCommand()`、顶层抽样与 `tool:glob` 提示词段 |
| [`src/grep.ts`](src/grep.ts) | `grep` 工具模式、`buildGrepCommand()`、`--json` 解析与 `tool:grep` 提示词段 |
| [`src/search-core.ts`](src/search-core.ts) | `runRipgrep()`、`SearchError`（`SEARCH_*` 错误码）、行预览裁剪与 spill 交接 |
| [`src/presentation.ts`](src/presentation.ts) | `SearchMeta` 按文件分组与 `SearchResultView` 投影 |
| [`src/direct-call.ts`](src/direct-call.ts) | 在 `tools/post-execute` 中筛选顶层直接调用以执行 spill 格式化 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [文件系统分组概览](../README.zh.md) — 对比搜索工具与 `ctx.fs` 文件工具。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 执行底层 ripgrep 进程启动。
- [`@game-agent/util-ripgrep`](../../util/ripgrep/src/index.ts) — 解析并调用内置 `@vscode/ripgrep` 二进制文件。
- [`@game-agent/spill`](../../spill/spill/README.zh.md) — 可选的 `ctx.spillStore`，用于持久化超限搜索结果。

-----

<a id="model-experience"></a>
## 模型体验

### `glob` 与 `grep`

#### 模型看到什么

`glob` 与 `grep` 注册作用域感知的 `ctx.systemPrompt` 提示词段（`tool:glob`、`tool:grep`），引导模型优先使用它们而非 Shell 中的 `find`、`grep` 或 `rg`。`glob` 返回按修改时间排序的工作区相对路径（超限时可跨顶层目录抽样）；`grep` 返回按文件分组的 `lineNumber: line` 匹配结果；超限且挂载 `ctx.spillStore` 时，输出中附带 spill 恢复路径。

#### Token 影响

默认上限（`globMaxResults: 100`、`grepMaxMatches: 250`、`grepMaxLineBytes: 2000`）控制了宽泛仓库搜索的上下文体积，同时 `searchMetaMaxBytes: 65536` 避免持久化卡片元数据无限增长。

#### KV Cache 影响

`tool:glob` 与 `tool:grep` 的提示词段及工具 schema 在同一作用域（`ctx.tools.get(..., scope)`）内保持静态，可维持跨轮次前缀缓存命中。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts)、[`src/glob.ts`](src/glob.ts) 与 [`src/grep.ts`](src/grep.ts) 中核实：

- 通过 `ctx.subprocess` 而非 `ctx.fs` 运行 ripgrep，要求 `ctx.workingDirectory` 所在子进程目录树与 `ctx.fs` 工作区一致；若跨隔离执行世界部署，后续 `read` 调用会失效。
- `grep` 的 `include` 仅接受单个正向 glob（如 `*.{ts,tsx}`）；逗号分隔列表与 `!` 否定模式会以 `ToolArgsError` 拒绝。
- 原始 stdout 超过 `rawOutputMaxBytes`（默认 20 MB）时直接以 `SEARCH_RAW_OUTPUT_OVERFLOW` 失败，不流式返回部分匹配。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
