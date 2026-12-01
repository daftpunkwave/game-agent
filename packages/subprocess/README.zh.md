---
description: "subprocess 包分组：抽象 ctx.subprocess seam、带环境清理的本地进程/PTY 运行器与底层 Win32 进程原语。"
kind: "package-group"
---

# subprocess/ — 子进程 Seam、本地运行器与 Win32 原语

[English](README.md) | 中文

## 概述

`subprocess/` 包分组将子进程创建、环境变量脱敏、受管进程树终止、有界 spill 输出捕获与终端分配统一封装在 `ctx.subprocess` 背后。`@game-agent/subprocess` 定义抽象 `SubprocessRuntime` seam、`scrubbedParentEnv()`、`SubprocessError` 错误码与继承式 `./control` 通道协议；`@game-agent/subprocess-local` 在宿主机上通过 Linux user-systemd scope、Windows Job Object 与懒加载 `node-pty` 实现该服务；`@game-agent/win32-process` 则是供 `subprocess-local` 与 `sandbox-windows-acl` 复用的底层 `koffi` Win32 进程、stdio 与 Job Object 原语库。

## 目录

- [包清单](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包清单

三个包分别负责抽象 `ctx.subprocess` 约定、宿主机运行器提供方与底层 Win32 绑定库：

| 包目录 | 角色 / 键 | 职责 |
|---|---|---|
| [`subprocess/`](subprocess/README.zh.md) | `ctx.subprocess` | 抽象 `SubprocessRuntime` 服务、`scrubbedParentEnv()`、`./control` 通道与 `SubprocessError` |
| [`subprocess-local/`](subprocess-local/README.zh.md) | `LocalSubprocessRuntime`（`ctx.subprocess`） | 本地提供方，含 Linux systemd scope、Windows Job 运行器、spill 捕获与 `node-pty` 终端 |
| [`win32-process/`](win32-process/README.zh.md) | 库包 | 基于懒加载 `koffi` 的 Win32 进程、stdio、命令行转义与 Job Object 原语 |

<a id="related-documentation"></a>
## 相关文档

- [执行与沙箱子系统](../../docs/subsystems/execution-and-sandbox.zh.md) — 串联 `ctx.subprocess` 与 `shell`、`sandbox`、`fs` 及 `terminal`。
- [`@game-agent/bash-local`](../shell/bash-local/README.zh.md) 与 [`@game-agent/pwsh-local`](../shell/pwsh-local/README.zh.md) — 运行在 `ctx.subprocess` 之上的 Shell 执行器。
- [`@game-agent/sandbox-windows-acl`](../sandbox/sandbox-windows-acl/README.zh.md) — 消费 `@game-agent/win32-process` 创建 Windows 受限令牌子进程。
- [`@game-agent/terminal-bash`](../terminal/terminal-bash/README.zh.md) — 通过 `ctx.subprocess.spawnTerminal()` 启动持久化 PTY 会话。
- [工作区包分组](../README.zh.md) — 仓库分组布局与边界规则。

<a id="dev-note"></a>
## 开发备注

无。
