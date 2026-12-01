---
description: "通过 Linux systemd scope、Windows Job 隔离、输出 spill 与懒加载 node-pty 终端实现 ctx.subprocess 的 LocalSubprocessRuntime。"
kind: "package-reference"
---

# @game-agent/subprocess-local

[English](README.md) | 中文

## 概述

`@game-agent/subprocess-local` 在宿主机操作系统上实现 `ctx.subprocess`（`LocalSubprocessRuntime`）。它在 Linux user-systemd scope 或 Windows Job Object 中启动普通子进程（当原生范围所有权不可用时，例如 macOS，会打印一次告警并降级回退），清除宿主敏感凭证，通过 `./output` 捕获有界 stdout/stderr 尾部与可选 spill 文件，按需懒加载 `node-pty` 分配终端（不可加载时抛出 `SUBPROCESS_PTY_UNAVAILABLE`），并在服务销毁或宿主机退出时清理所有存活范围。本包不定义插件 `Config`，所有参数由调用方规格显式传入。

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

在任何本地运行时 profile 中挂载 `@game-agent/subprocess-local`（`@game-agent/base` 以 `id: subprocess` 挂载）以提供 `ctx.subprocess`。

### 何时选用

当命令、ripgrep 搜索、MCP stdio 服务或 PTY 终端直接在宿主机操作系统上运行时选用 `@game-agent/subprocess-local`。仅当进程跨越远程 worker 或虚拟机边界执行时才需替换。

### 最小配置

`LocalSubprocessRuntime` 不需要插件 `Config`，直接挂载类即可：

```yaml
- id: subprocess
  name: '@game-agent/subprocess-local'
```

`LocalSubprocessRuntime`、`./output`（`OutputCollector`）与私有 `./runner` 入口见 [`src/index.ts`](src/index.ts)、[`src/output.ts`](src/output.ts) 与 [`src/bin.ts`](src/bin.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **按平台选择的受管范围**：`LinuxScopeSelector` 仅探测一次 `systemd-run --user` 与私有 `linux-execve` 引导程序（仅当启动未及 exec 失败时重探），Windows 则探测 `probeWindowsJob()` 并通过基于 `@game-agent/win32-process` Job Object 的私有 `@game-agent/subprocess-local/runner`（`spawn-runner.ts`）启动。不支持原生范围的平台（如 macOS）发出一次警告后回退至进程组/进程树终止。
- **输出收集与 spill 文件**：[`src/output.ts`](src/output.ts) 在内存中保留有界 UTF-8 尾部，在启用 `SubprocessCollect.spill` 时将完整流写入私有临时 spill 文件，并在进程退出后按 `graceMs` 上限排空遗留句柄。
- **终端与 Shell 活动探测**：[`src/terminal.ts`](src/terminal.ts) 懒加载 `node-pty`（`win32` 下启用 `useConptyDll: true`），结合系统进程表检查（`process-inspector.ts` / `windows-inspector.ts`）与私有 Shell 活动文件（`shell-activity.ts`），并在 `terminate()` 时等待整个会话完全停稳（quiescence）。
- **销毁与宿主机退出保障**：服务释放时会终止所有存活句柄与终端并等待 `waitForExit()`；同步 `process.prependListener('exit', ...)` 处理器在进程意外退出时强制清理残留范围。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSubprocessRuntime` 服务（`resolveExecutable`、`spawn`、`terminalEnvironment`、`spawnTerminal`、资源清理） |
| [`src/spawn.ts`](src/spawn.ts)、[`src/managed-owner.ts`](src/managed-owner.ts) | 普通子进程启动、stdio 接线、分阶段 `TERM`→`KILL` / `taskkill` 与归属绑定 |
| [`src/output.ts`](src/output.ts) | `./output` `OutputCollector`、有界尾部保留与私有临时 spill 文件 |
| [`src/linux-scope.ts`](src/linux-scope.ts)、[`src/linux-scope-selector.ts`](src/linux-scope-selector.ts)、[`src/linux-execve.ts`](src/linux-execve.ts) | Linux user-systemd scope 启动器、探测缓存与懒加载 `execve` 引导 |
| [`src/windows-job.ts`](src/windows-job.ts)、[`src/spawn-runner.ts`](src/spawn-runner.ts)、[`src/runner-launch.ts`](src/runner-launch.ts)、[`src/runner-protocol.ts`](src/runner-protocol.ts)、[`src/control-spawn.ts`](src/control-spawn.ts)、[`src/bin.ts`](src/bin.ts) | 私有 `./runner` 启动器、Windows Job Object 运行器与内部 IPC 协议 |
| [`src/terminal.ts`](src/terminal.ts)、[`src/process-inspector.ts`](src/process-inspector.ts)、[`src/windows-inspector.ts`](src/windows-inspector.ts)、[`src/shell-activity.ts`](src/shell-activity.ts) | 懒加载 `node-pty` 终端句柄、前台/进程表检测与 Shell 活动钩子 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [子进程分组概览](../README.zh.md) — 对比 `subprocess-local` 与 `subprocess`、`win32-process`。
- [`@game-agent/subprocess`](../subprocess/README.zh.md) — `SubprocessRuntime` seam、`scrubbedParentEnv()` 与 `./control`。
- [`@game-agent/win32-process`](../win32-process/README.zh.md) — Windows 启动使用的底层 Win32 Job Object 与 stdio 原语。
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.zh.md) — 消费 `spawnTerminal()` 托管持久化交互式 Shell。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash`、`@game-agent/tool-pwsh`、`@game-agent/tool-fs-search` 与 `@game-agent/terminal-bash`，在不直接增加模型提示词的前提下控制环境变量脱敏、输出 spill 路径与进程树清理。

#### KV Cache 影响

自身无直接影响；`@game-agent/subprocess-local` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 中核实：

- 在 macOS（`darwin`）以及无法使用 `systemd-run --user` 或 Windows Job 运行器的宿主机上，`LocalSubprocessRuntime` 会告警回退到较弱的进程组/进程树清理模式，脱离进程组的孙进程可能绕过 `waitForExit()`。
- 在 Windows（`win32`）上，`node-pty` ConPTY 终端运行在 Windows Job 隔离之外（`kind === 'terminal'` 走回退模式）。
- `spawnTerminal()` 依赖运行时可加载的 `node-pty` 原生二进制模块；缺失时抛出 `SubprocessError`（`SUBPROCESS_PTY_UNAVAILABLE`）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
