---
description: "宿主插件（ctx.workspaceChanges）：用 git 工作树快照和文件工具编辑前后的整文件留存，记录每个顶层轮次改动了哪些文件，并按需提供逐文件对比。"
kind: "package-reference"
---

# `@game-agent/workspace-changes`

[English](README.md) | 中文

## 概述

`@game-agent/workspace-changes` 记录每个顶层轮次改动了哪些文件。它在轮次开始和结束时给 git 工作树做快照，对 git 覆盖不到的路径，在每次文件工具编辑前后留存整份文件，并用一条 `workspace/changes` 会话事件宣告每份汇总。会话存续期间，客户端通过 `ctx.workspaceChanges` 读取汇总和逐文件的行级对比。客户端需要展示一轮改动时选用本包；不在 git 仓库中或没有 git 时，只列出文件工具的编辑。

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

在宿主上与 `@game-agent/subprocess`、`@game-agent/fs` 一起挂载本插件；它观察每个带工作目录的顶层会话。

### 适用场景

客户端要列出或对比一轮改动过的文件时，选用 `@game-agent/workspace-changes`。它在每个顶层轮次都会运行 `git`，没有客户端读取汇总时不必挂载。subagent 会话不单独生成汇总；它们在父轮次期间改动同一仓库的文件时，会出现在父轮次的快照中。

### 最小配置

```yaml
- id: workspace-changes
  name: '@game-agent/workspace-changes'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `timeoutMs` | `number` | `30000` | 单条 `git` 命令可运行的毫秒数，超时则放弃该轮记录 |
| `outputMaxBytes` | `number` | `8388608` | 每条命令保留的 `git` 输出字节数；差异列表更大时放弃该轮记录 |
| `maxFiles` | `number` | `500` | 单份汇总携带的文件数；`total` 仍统计全部改动文件 |
| `maxFileBytes` | `number` | `2097152` | 编辑前后留存或为对比读取的最大文件大小 |
| `diffTimeoutMs` | `number` | `100` | 行级对比可运行的毫秒数，超时则把所有行显示为整行替换 |

每个字段都必须是正整数；[`src/index.ts`](src/index.ts) 定义了 `Config` 与 `apply()`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明快照和留存如何汇成一份汇总；对外可观察的约定见[使用本包](#use-this-package)。

### 设计概念

每个顶层会话有一个 `TurnRecorder`，跟随 `turn/start`、`tool/result`、`workspace-root/change` 与 `turn/end` 事件。快照通过私有索引和对象库把完整工作树（包括未跟踪但未被忽略的文件）写成一个树对象，因此仓库自身的索引、对象、引用和工作树都不变。文件工具的编辑在执行前留存：`fs/write-intent`、`fs/edit-intent` 与 `fs/delete-intent` 监听器每轮对同一目标只复制一次，工具执行会等待复制完成。轮次结束时，只有快照覆盖不到的留存路径才用副本对比：仓库中被忽略的文件、没有快照时每个被编辑的文件，以及工作目录之外且不在临时目录下的文件。随后记录器追加带轮次号的 `workspace/changes`，并把汇总保存在宿主上；只有客户端请求时，`diff()` 才计算带三行上下文的统一差异块。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`ctx.workspaceChanges` 与事件监听器 |
| [`src/recorder.ts`](src/recorder.ts) | `TurnRecorder`：按轮次的快照、留存、汇总与对比 |
| [`src/git.ts`](src/git.ts) | `git` 运行器、私有索引快照、树读取与 gitlink 发现 |
| [`src/capture.ts`](src/capture.ts) | 文件工具编辑前后的整文件留存 |
| [`src/compare.ts`](src/compare.ts) | 带时限的行级对比 |
| [`src/numstat.ts`](src/numstat.ts) | `git diff-tree --numstat` 输出的解析 |
| [`src/paths.ts`](src/paths.ts) | 相对工作目录、仓库或主目录的显示路径 |
| [`src/types.ts`](src/types.ts) | 汇总与对比类型、服务接口与会话事件声明 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/deliverables/`](../README.zh.md) — 交付指引、交付声明与改动记录的分组概览。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 其变更会让记录器跟着移动的会话目录。
- [`@game-agent/fs-observation-policy`](../../fs/fs-observation-policy/README.zh.md) — 监听同一组文件变更意图的另一个插件。

-----

<a id="model-experience"></a>
## 模型体验

无，因为汇总与对比通过 `ctx.workspaceChanges` 提供给客户端，宣告它们的 `workspace/changes` 事件只带轮次号，也不进入模型上下文。

#### KV Cache 影响

记录过程不增加提示词文本和工具，缓存的请求前缀不受影响。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts)、[`src/recorder.ts`](src/recorder.ts) 与 [`src/git.ts`](src/git.ts) 核实的当前行为：

- 汇总只保存在宿主内存中；会话释放或宿主重启后即消失，而 `workspace/changes` 事件仍留在日志里。
- 被忽略的文件只有在被文件工具编辑过时才会出现，嵌套仓库与子模块中的文件始终不会出现。
- `git` 命令超时或输出超过 `outputMaxBytes` 时，放弃该轮记录并记录一条警告。
- 大于 `maxFileBytes` 的文件和二进制文件只列出，不提供行级对比。
- 没有 `git` 时，shell 命令造成的改动不会被记录，因为只留存文件工具的编辑。
- 临时目录创建失败时会清除失败的 Promise，使释放流程可以完成，后续轮次能够重新尝试创建目录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
