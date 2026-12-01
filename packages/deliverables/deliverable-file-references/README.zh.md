---
description: "系统提示词指引插件：告诉模型在回答中如何链接已有文件，以及何时用 present 工具发布交付物。"
kind: "package-reference"
---

# `@game-agent/deliverable-file-references`

[English](README.md) | 中文

## 概述

`@game-agent/deliverable-file-references` 向系统提示词加入一个固定的 `ui:deliverable-file-references` 段落。该段落要求模型在最终回答中展示主要结果，用 Markdown 把每处提到的已有文件链接到其绝对路径，并且只在完整交付物需要单独访问时才使用 `present` 工具。客户端会把文件链接变成可点击引用、并渲染交付文件时，选用本包。它不注册工具，也不读取文件。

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

与 `@game-agent/system-prompt` 一起挂载本插件，它没有配置项。

### 适用场景

客户端会解析回答中的 Markdown 文件链接、并展示 [`@game-agent/tool-present`](../tool-present/README.zh.md) 记录的文件时，选用 `@game-agent/deliverable-file-references`。没有这样的客户端时，这段指引只会加长提示词，因此输出为纯文本的组成（例如一次性终端任务）不必挂载。

### 最小配置

```yaml
- id: deliverable-file-references
  name: '@game-agent/deliverable-file-references'
```

[`src/index.ts`](src/index.ts) 保存指引文本与 `apply()`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明指引如何进入提示词；对外可观察的约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 调用一次 `ctx.systemPrompt.section()`，传入名称 `ui:deliverable-file-references`、注册表顺序 `DELIVERABLE_FILE_REFERENCES`、固定的指引文本和一行 retirement 说明。段落的生命周期与插件相同：卸载插件即移除该段落，已经收到过它的会话改为收到这行 retirement 说明，正在进行的对话由此得知先前的指引不再适用。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、指引文本与 `apply()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/deliverables/`](../README.zh.md) — 交付指引、交付声明与改动记录的分组概览。
- [`@game-agent/tool-present`](../tool-present/README.zh.md) — 指引要求模型用来发布交付物的工具。
- [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) — 段落注册表、排序与 retirement 说明。

-----

<a id="model-experience"></a>
## 模型体验

### `ui:deliverable-file-references`

#### 模型看到什么

一段系统提示词：在最终回答中展示主要结果；用 `![Description](</absolute/path>)` 嵌入图片、用 `[Description](</absolute/path>)` 链接文件；Markdown 文件目标用尖括号包住；只对完整交付物使用 `present`；在命令和代码块之外，把每处提到的已有文件链接到其绝对路径，可附 `#L24` 或 `#L24-L30`；链接文字中不写完整路径。

#### Token 影响

挂载期间每次请求多一段约 190 个英文单词的文本。

#### KV Cache 影响

文本固定，因此该段落保持在稳定的系统提示词前缀中；挂载或卸载插件只会改变前缀一次。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下为对照 [`src/index.ts`](src/index.ts) 核实的当前行为：

- 指引提到了 `present`，但本插件不会挂载 `@game-agent/tool-present`；只加这段指引而不挂工具的组成，会给模型无法执行的建议。
- 文本固定、没有配置项，链接语法和措辞无法按客户端调整。
- 本包没有测试：它唯一的测试把文本与录制的系统提示词快照比对，而这些快照不在本仓库中。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
