---
description: "shell 包分组：抽象 ctx.shell seam、受管 GAME_AGENT_* 环境注册表、本地与沙箱 bash/pwsh 执行器及面向模型工具。"
kind: "package-group"
---

# shell/ — Shell Seam、环境、执行器与工具

[English](README.md) | 中文

## 概述

`shell/` 包分组为 **game-agent** 提供无状态与持久化命令执行能力。`@game-agent/shell` 定义抽象 `ShellExecutor` 服务（`ctx.shell`）与 `parseExitStatus()`，`@game-agent/shell-env` 管理可信 `GAME_AGENT_*` 环境变量的 `ctx.shellEnv` 注册表。`@game-agent/bash-local`、`@game-agent/bash-sandbox`、`@game-agent/pwsh-local` 与 `@game-agent/pwsh-sandbox` 基于 `ctx.subprocess` 和可选 `ctx.sandbox` 实现 `ctx.shell`。上层 `@game-agent/tool-bash` 与 `@game-agent/tool-pwsh` 暴露按次拉起进程且支持 `ctx.jobs` 后台提升的工具，而 `@game-agent/tool-bash-persistent` 与 `@game-agent/tool-pwsh-persistent` 通过 `ctx.terminals` 暴露有状态 PTY Shell 工具。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

十个包分别承担 `ctx.shell` 约定、`GAME_AGENT_*` 环境注册表、单次进程执行器以及单次/持久化模型工具：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`shell/`](shell/README.zh.md) | `ctx.shell` | 抽象 `ShellExecutor` 服务约定、`ShellExecRequest`/`ShellRunResult` 类型与 `parseExitStatus()` |
| [`shell-env/`](shell-env/README.zh.md) | `ctx.shellEnv` | 受管 `GAME_AGENT_*` 环境变量注册表，含内置环境事实与按 fiber 释放的贡献者 |
| [`bash-local/`](bash-local/README.zh.md) | `LocalBashExecutor`（`ctx.shell`） | 基于 `ctx.subprocess` 的无围栏本地 `bash -c` 执行器，支持动态预算配置 |
| [`bash-sandbox/`](bash-sandbox/README.zh.md) | `SandboxBashExecutor`（`ctx.shell`） | 继承 `LocalBashExecutor` 并通过 `ctx.sandbox` 隔离 `bash -c` 的沙箱执行器 |
| [`pwsh-local/`](pwsh-local/README.zh.md) | `PwshLocalExecutor`（`ctx.shell`） | 基于 `ctx.subprocess` 的无围栏本地 `pwsh -Command` 执行器，带 UTF-8 前导语句 |
| [`pwsh-sandbox/`](pwsh-sandbox/README.zh.md) | `SandboxPwshExecutor`（`ctx.shell`） | 继承 `PwshLocalExecutor` 并通过 `ctx.sandbox` 隔离 `pwsh` 的沙箱执行器 |
| [`tool-bash/`](tool-bash/README.zh.md) | `tool-bash` | 基于 `ctx.shell` 的面向模型单次 `bash` 工具，支持 `ctx.jobs` 与沙箱提权 |
| [`tool-pwsh/`](tool-pwsh/README.zh.md) | `tool-pwsh` | 基于 `ctx.shell` 的面向模型单次 `pwsh` 工具，含 Windows 沙箱提示 |
| [`tool-bash-persistent/`](tool-bash-persistent/README.zh.md) | `tool-bash-persistent` | 基于 `ctx.terminals` 的按归属者隔离有状态 `bash` 工具，跨调用保留 `cwd` 与环境变量 |
| [`tool-pwsh-persistent/`](tool-pwsh-persistent/README.zh.md) | `tool-pwsh-persistent` | 基于 `ctx.terminals` 的按归属者隔离有状态 `pwsh` 工具，跨调用保留 `cwd` 与环境变量 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 串联 `ctx.shell`、`ctx.sandbox`、`ctx.subprocess`、`ctx.terminals` 与 `ctx.jobs`。
- [`@game-agent/subprocess`](../subprocess/subprocess/README.zh.md) — 为 `bash-local` 与 `pwsh-local` 启动并终止受管子进程范围。
- [`@game-agent/terminal`](../terminal/terminal/README.zh.md) — 提供持久化 Shell 工具所依赖的按归属者隔离 `ctx.terminals` PTY 服务。
- [`@game-agent/jobs`](../jobs/jobs/README.zh.md) — 为 `tool-bash` 与 `tool-pwsh` 跟踪后台与超时提升任务。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
