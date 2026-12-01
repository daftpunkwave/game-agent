---
description: "面向模型的 present 工具：把已有的工作区文件声明为本轮交付物，并记为 deliverables/presented 会话事件。"
kind: "package-reference"
---

# `@game-agent/tool-present`

[English](README.md) | 中文

## 概述

`@game-agent/tool-present` 注册面向模型的 `present` 工具。模型传入一个或多个已存在的普通文件，每个可附简短说明；调用成功后，系统向调用方会话追加一条 `deliverables/presented` 事件，客户端据此把这些文件展示为本轮交付物。文件只按路径引用、不做复制，用户打开的是文件的当前内容。需要让模型把文档、表格等成品文件指给用户、而不是把内容贴进回答时，选用本包。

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

在已提供 `ctx.tools`、`ctx.fs`、`ctx.agents` 与 `ctx.workingDirectory` 的 agent 组成中挂载本插件。

### 适用场景

客户端会渲染交付文件（例如显示为文件卡片）时选用 `@game-agent/tool-present`。建议同时挂载 [`@game-agent/deliverable-file-references`](../deliverable-file-references/README.zh.md)，其提示词指引告诉模型何时调用 `present`、何时用行内链接即可。客户端不读取 `deliverables/presented` 事件的组成不必挂载。

### 最小配置

```yaml
- id: present
  name: '@game-agent/tool-present'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxFiles` | `number` | `8` | 单次调用接受的最多文件数，必须是正整数 |

[`src/index.ts`](src/index.ts) 定义了 `Config`、工具 schema 与 `apply()`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明一次调用如何变成会话事件；对外可观察的约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 校验 `maxFiles`，并通过 `ctx.tools.register(defineTool(...))` 注册 `present`，因此每次调用都经过共享的工具执行流水线。`execute()` 要求调用方是处于打开轮次中的 agent，按 `ctx.workingDirectory.ensure()` 解析每个路径，拒绝不存在的路径和非普通文件（`FS_NOT_FOUND`、`FS_NOT_REGULAR_FILE`），返回带绝对路径的 `{ turn, files }`。事件只在最终结果确定后写入：`tools/result` 监听器追加包含轮次、调用 id 与文件列表的 `deliverables/presented`，并跳过失败的结果，所以被后续策略步骤改为错误的调用不会留下交付记录。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`present` 工具与 `tools/result` 监听器 |
| [`src/types.ts`](src/types.ts) | `PresentedFile` 与 `deliverables/presented` 会话事件声明 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/deliverables/`](../README.zh.md) — 交付指引、交付声明与改动记录的分组概览。
- [`@game-agent/deliverable-file-references`](../deliverable-file-references/README.zh.md) — 决定模型何时调用 `present` 的提示词指引。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 工具所经过的注册表与执行流水线。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 相对路径的解析基准目录。

-----

<a id="model-experience"></a>
## 模型体验

### `present`

#### 模型看到什么

工具 schema `present({ files: [{ path, description? }] })`，其说明写明宿主可能只在本轮结束后才展示交付文件、建议每次只交一到两个、最多四个。调用成功后，结果中每个文件渲染为一行 `Presented <绝对路径>`。

#### Token 影响

挂载期间每次请求多一个小型工具 schema，结果中每个交付文件多一行短文本。

#### KV Cache 影响

插件挂载期间 schema 不变，保持在稳定的请求前缀中；挂载或卸载插件会改变工具列表和缓存前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 核实的当前行为：

- 文件只按路径记录；调用之后移动、修改或删除文件，会改变或破坏用户打开的内容。
- 只接受普通文件；目录和其他类型的条目报 `FS_NOT_REGULAR_FILE`。
- schema 要求每次最多四个文件，实际执行的上限是 `maxFiles`（默认 `8`）。
- 不在 agent 会话或打开轮次中的调用会报工具上下文错误。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
