---
description: "jobs 包分组：抽象 ctx.jobs 后台任务注册表 seam、内存本地注册表与面向模型的任务控制工具。"
kind: "package-group"
---

# jobs/ — 后台任务注册表与模型控制工具

[English](README.md) | 中文

## 概述

`jobs/` 包分组将长耗时异步工具任务的跟踪管理从 Shell 执行器与 subagent 运行器中解耦出来。`@game-agent/jobs` 定义抽象 `JobRegistry` 服务（`ctx.jobs`）、客户端安全视图（`./view`）、`JobError` 错误码与工作区归档准入检查；`@game-agent/jobs-local` 在内存中实现带有限 UTF-8 输出环、拉取源泵、按归属者并发上限与作用域事件路由的注册表；`@game-agent/tool-jobs` 挂载必需的控制器，注册 `job_output`、`job_list` 与 `job_kill`，并向 agent（智能体）会话投递未收集的完成通知。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别负责抽象 `ctx.jobs` 约定、进程内注册表实现与面向模型的任务控制插件：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`jobs/`](jobs/README.zh.md) | `ctx.jobs` | 抽象 `JobRegistry` 服务、`./types`、客户端安全 `./view` 投影与 `JobError` |
| [`jobs-local/`](jobs-local/README.zh.md) | `LocalJobRegistry`（`ctx.jobs`） | 进程内注册表，提供 `OutputRing` 保留、拉取泵与作用域 `JobEventHub` |
| [`tool-jobs/`](tool-jobs/README.zh.md) | `tool-jobs` | 挂载控制器、注册 `job_output`/`job_list`/`job_kill` 并投递完成通知 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 梳理 `ctx.jobs` 与 Shell 及 subagent 产生方的关系。
- [`@game-agent/tool-bash`](../shell/tool-bash/README.zh.md) 与 [`@game-agent/tool-pwsh`](../shell/tool-pwsh/README.zh.md) — 在 `ctx.jobs` 上启动后台及超时提升的 Shell 任务。
- [`@game-agent/subagent`](../subagent/subagent/README.zh.md) — 将 subagent 运行集成到 `ctx.jobs` 监管中。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
