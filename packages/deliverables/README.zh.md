---
description: "deliverables 包分组：位于 packages/deliverables/ 下的文件链接模型指引、把交付文件记入会话日志的 present 工具，以及按轮记录的工作区改动。"
kind: "package-group"
---

# `deliverables/` — 一轮交付或改动的文件

[English](README.md) | 中文

## 概述

`deliverables` 包分组让宿主能向用户展示 agent（智能体）产出或改动了哪些文件。`@game-agent/deliverable-file-references` 在系统提示词中加入如何链接已有文件、何时调用 `present` 的指引，`@game-agent/tool-present` 注册 `present` 工具，把选定的文件记为 `deliverables/presented` 会话事件，`@game-agent/workspace-changes` 用 git 快照和整文件留存记录每一轮的文件改动。这些包都不渲染文件，由客户端读取记录下来的事件和对比结果。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个插件分别负责模型指引、显式交付声明与自动改动记录。

| 包目录 | 插件 | 职责 |
|---|---|---|
| [`deliverable-file-references/`](deliverable-file-references/README.zh.md) | `deliverable-file-references` | 关于链接已有文件与调用 `present` 的系统提示词段落 |
| [`tool-present/`](tool-present/README.zh.md) | `tool-present` | 面向模型的 `present` 工具，把文件记为 `deliverables/presented` 事件 |
| [`workspace-changes/`](workspace-changes/README.zh.md) | `workspace-changes` | 按轮记录的工作区文件改动与逐文件对比 |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/tools`](../core/tools/README.zh.md) — `present` 所经过的工具注册表与执行流水线。
- [`@game-agent/system-prompt`](../core/system-prompt/README.zh.md) — 承载文件引用指引的段落注册表。
- [`@game-agent/working-directory`](../session/working-directory/README.zh.md) — 解析相对路径所用的会话工作目录。

<a id="dev-note"></a>
## 开发备注

无。
