---
description: "workflow 包分组：位于 packages/workflow/ 下的工作流引擎接口、基于沙箱化 Node.js 程序化工具调用运行时的引擎实现，以及面向模型的 workflow 工具。"
kind: "package-group"
---

# `workflow/` — 脚本化多 agent 编排

[English](README.md) | 中文

## 概述

`workflow` 包分组让模型运行一段 JavaScript 编排脚本，把工作分发给多个 subagent，并返回一个 JSON 值。`@game-agent/workflow` 定义 `ctx.workflowEngine` 接口、运行相关的类型和 `workflow/*` 事件；`@game-agent/workflow-ptc` 在沙箱化的 Node.js 程序化工具调用运行时中实现该接口；`@game-agent/tool-workflow` 提供 `workflow` 工具，可选以后台任务方式运行。脚本没有文件系统、网络或定时器 API：每一份实际工作都由一个 subagent 完成。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别负责引擎接口、引擎实现与面向模型的工具。

| 包目录 | 服务 / 插件 | 职责 |
|---|---|---|
| [`workflow/`](workflow/README.zh.md) | `ctx.workflowEngine`（`WorkflowEngine`） | 抽象引擎接口、运行与结果类型、错误码与 `workflow/*` 事件 |
| [`workflow-ptc/`](workflow-ptc/README.zh.md) | `ctx.workflowEngine` | 在沙箱化 Node.js 运行时中执行脚本、经 `ctx.subagents` 启动子 agent 的引擎 |
| [`tool-workflow/`](tool-workflow/README.zh.md) | `tool-workflow` | 面向模型的 `workflow` 工具，支持前台与后台运行并写入会话记录 |

<a id="related-documentation"></a>
## 相关文档

- [`@game-agent/subagent`](../subagent/subagent/README.zh.md) — 每次 `agent()` 调用所经过的子 agent 提供方。
- [`@game-agent/ptc-runtime`](../ptc-runtime/ptc-runtime/README.zh.md) — 引擎执行脚本所用的程序化工具调用运行时。
- [`@game-agent/jobs`](../jobs/jobs/README.zh.md) — `run_in_background` 使用的后台任务注册表。

<a id="dev-note"></a>
## 开发备注

无。
