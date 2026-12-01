---
description: "面向模型的 workflow 工具：经 ctx.workflowEngine 在前台或作为后台任务运行 JavaScript 编排脚本，并把每次运行记录到父会话中。"
kind: "package-reference"
---

# `@game-agent/tool-workflow`

[English](README.md) | 中文

## 概述

`@game-agent/tool-workflow` 注册面向模型的 `workflow` 工具（名称可配置），以及一个提示词段落，规定只有在用户明确要求工作流或大规模多 agent 编排时才使用它。一次调用传入 JavaScript 脚本、元数据块和可选的 `args`；工具在 `ctx.workflowEngine` 上启动它，等待 JSON 结果，并把任何未正常完成的停止转成工具错误。设置 `run_in_background` 时，运行改为后台任务。每个由顶层工具调用启动的运行还会以 `tool-workflow/*` 事件记录到父会话中。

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

在 `ctx.tools`、`ctx.systemPrompt` 和一个工作流引擎（例如 [`@game-agent/workflow-ptc`](../workflow-ptc/README.zh.md)）之后挂载本工具。

### 适用场景

希望模型能把一个任务分发给多个 subagent、带阶段和结构化结果时，选用 `@game-agent/tool-workflow`。后台运行需要一个为调用方提供控制器的 `ctx.jobs` 注册表，例如 [`@game-agent/jobs-local`](../../jobs/jobs-local/README.zh.md) 加 [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.zh.md)；没有时请设置 `enableRunInBackground: false`。

### 最小配置

```yaml
- id: tool-workflow
  name: '@game-agent/tool-workflow'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `toolName` | `string` | `workflow` | 面向模型的工具名；提示词段落名为 `tool:<toolName>` |
| `maxResultChars` | `number` | `50000` | 渲染结果的长度上限；更长的 JSON 值会被截断并附说明 |
| `enableRunInBackground` | `boolean` | `true` | 是否提供 `run_in_background`；为 `false` 时拒绝后台调用 |

[`src/index.ts`](src/index.ts) 定义了 `Config`、工具 schema 与 `apply()`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明两条运行路径；约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 注册 `tool:<toolName>` 提示词段落，并通过 `ctx.tools.register` 注册工具，因此调用都经过共享的工具执行流水线。前台调用启动运行、等待 `run.result`、始终释放运行，并在 `maxResultChars` 以内把结果值渲染为 JSON。后台调用注册一个由调用方拥有的 `ctx.jobs` 任务来启动运行，并立即返回任务 id；`workflow/*` 进度以日志行写入任务输出，`job_output` 不把这些行展示给模型，结果值随任务完成通知送达。另外，对于没有嵌套在其他工具调用中的调用，记录器向父会话写入 `tool-workflow/run-start`、`agent-start`、`agent-end` 与 `run-end` 事件；追加失败时记录一条警告并停止记录该次运行。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、工具 schema 与说明、前台与后台路径、会话记录器 |
| [`src/record.ts`](src/record.ts) | 把 `workflow/*` 事件镜像到后台任务输出的进度镜像 |
| [`src/types.ts`](src/types.ts) | `tool-workflow/*` 会话事件声明与负载类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/workflow/`](../README.zh.md) — 引擎接口、引擎实现与工具的分组概览。
- [`@game-agent/workflow-ptc`](../workflow-ptc/README.zh.md) — 执行脚本并启动子 agent 的引擎。
- [`@game-agent/jobs`](../../jobs/jobs/README.zh.md) — `run_in_background` 背后的后台任务注册表。
- [`@game-agent/subagent`](../../subagent/subagent/README.zh.md) — 每次 `agent()` 调用创建的子 agent。

-----

<a id="model-experience"></a>
## 模型体验

### `workflow` 与 `tool:workflow`

#### 模型看到什么

一段 `tool:workflow` 提示词，只允许在用户明确要求工作流或大规模多 agent 编排时使用本工具，一两次委派则优先使用普通的 subagent 调用。工具说明列出脚本辅助项（`agent`、`pipeline`、`parallel`、`phase`、`log`、`args`）、哪些误用会结束脚本，以及脚本没有文件、网络、定时器和 Node.js API。参数为 `script`、`meta`、可选的 `args` 与可选的 `run_in_background`。前台结果是脚本的 JSON 值；后台结果是任务 id。

#### Token 影响

挂载期间每次请求多一段提示词和一段较长的工具说明；结果中加入渲染后的 JSON 值，上限为 `maxResultChars`。

#### KV Cache 影响

对给定配置而言，段落和 schema 是固定的，保持在稳定的请求前缀中；修改 `toolName` 或 `enableRunInBackground`，或卸载插件，都会改变前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 核实的当前行为：

- 脚本在每次调用时内联传入；没有可列出或复用的已保存工作流库。
- 没有挂载为调用方提供控制器的 `ctx.jobs` 注册表时，后台运行会以上下文错误失败。
- 超过 `maxResultChars` 的结果在渲染文本中会被截断。
- 会话记录只为顶层工具调用启动的运行写入，嵌套在程序化工具调用程序中的调用不写；某次运行第一次追加失败后，该运行余下的记录不再写入。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
