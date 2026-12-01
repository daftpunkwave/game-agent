---
description: "terminal 包分组：按归属者隔离的 ctx.terminals PTY 会话注册表与本地 bash/pwsh PTY 后端。"
kind: "package-group"
---

# terminal/ — 持久化 PTY 会话与本地后端

[English](README.md) | 中文

## 概述

`terminal/` 包分组为 **game-agent** 提供按归属者隔离的持久化伪终端（PTY）会话。`@game-agent/terminal` 定义 `TerminalSessionService`（`ctx.terminals`），负责会话标识（`TerminalSessionId`）、后端注册、严格的按 `Agent` 权限校验、互斥交互式发送、回滚缓冲读取、前台信号投递与可等待清理。`@game-agent/terminal-bash` 则基于 `ctx.subprocess.spawnTerminal()`、`@xterm/headless` 与 `ctx.sandboxPolicy` 注册本地 `'shell'` 后端，同时支持 `bash` 与 `pwsh` 方言。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

两个包分别负责按归属者隔离的 PTY 注册表服务与本地交互式 Shell 后端：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`terminal/`](terminal/README.zh.md) | `ctx.terminals` | `TerminalSessionService` 注册表、`TerminalBackend` 约定与 `TerminalError` 错误码 |
| [`terminal-bash/`](terminal-bash/README.zh.md) | `terminal-bash` | 基于 `ctx.subprocess`、`@xterm/headless` 与 `ctx.sandboxPolicy` 的本地 `bash`/`pwsh` PTY 后端 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 梳理 `ctx.terminals` 与 `ctx.subprocess`、`ctx.shell`、`ctx.sandbox` 的关系。
- [`@game-agent/subprocess`](../subprocess/subprocess/README.zh.md) — 为 `@game-agent/terminal-bash` 提供 `spawnTerminal()` 原语。
- [`@game-agent/tool-bash-persistent`](../shell/tool-bash-persistent/README.zh.md) 与 [`@game-agent/tool-pwsh-persistent`](../shell/tool-pwsh-persistent/README.zh.md) — 基于 `ctx.terminals` 的面向模型持久化 Shell 工具。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
