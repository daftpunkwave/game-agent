---
description: "抽象 ctx.subprocess SubprocessRuntime Service Definition、scrubbedParentEnv、受管进程/终端约定与 ./control 通道。"
kind: "package-reference"
---

# @game-agent/subprocess

[English](README.md) | 中文

## 概述

`@game-agent/subprocess` 定义了抽象的 `SubprocessRuntime` 内核服务（`ctx.subprocess`），为可执行文件查找（`resolveExecutable`）、受管进程启动（`spawn`）、终端分配（`spawnTerminal`、`terminalEnvironment`）与凭证脱敏的环境变量生成（`scrubbedParentEnv`）提供统一约定。调用方需在 `SubprocessSpawnSpec` 中显式声明 stdio 处置方式（`pipe`、`inherit` 或带可选 spill 文件的有界 `SubprocessCollect`），并通过 `AbortSignal` 控制超时取消。本包还导出 `SubprocessError` 错误码、`subprocessSpawnFailure()` 与 `@game-agent/subprocess/control` FD-3 双工通道辅助函数。运行时需挂载 `@game-agent/subprocess-local`。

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

在启动受管子进程、分配终端、脱敏子进程环境变量或实现 `SubprocessRuntime` 提供方时依赖 `@game-agent/subprocess`。

### 何时选用

每当包需要启动宿主机命令、MCP stdio 传输、ripgrep（`@game-agent/tool-fs-search`）、Shell 执行器或 PTY 后端（`@game-agent/terminal-bash`）时，都应通过 `@game-agent/subprocess` 消费 `ctx.subprocess`。运行时 profile 应挂载 `@game-agent/subprocess-local`。

### 最小配置

`@game-agent/subprocess` 导出抽象 `Service` 子类（`super(ctx, 'subprocess')`），自身不带插件 `Config`。在 `ctx.subprocess` 之外直接启动子进程的调用方也可导入 `scrubbedParentEnv()`：

```ts
import { scrubbedParentEnv, type SubprocessSpawnSpec } from '@game-agent/subprocess'
import { openInheritedControlChannel } from '@game-agent/subprocess/control'

const env = scrubbedParentEnv()
const control = openInheritedControlChannel()
```

完整约定见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts)、[`src/error.ts`](src/error.ts) 与 [`src/control.ts`](src/control.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **无隐藏默认值的显式规格 seam**：`SubprocessSpawnSpec` 与 `SubprocessTerminalSpawnSpec` 要求调用方显式给出 `cwd`、`stdio` 处置方式、`graceMs` 与输出上限，使策略留在消费方配置（`bash-local`、`tool-fs-search`、`terminal-bash`）中。
- **凭证与 `GAME_AGENT_*` 环境变量脱敏**：`scrubbedParentEnv()` 过滤匹配 `SENSITIVE_ENV_PATTERN`（`/KEY|PASSWORD|SECRET|TOKEN/i`）以及大小写无关 `GAME_AGENT_*` 前缀的宿主环境变量，并通过 `@game-agent/http-proxy` 的 `proxyEnvironmentForChild()` 叠加子进程代理配置。
- **非消费式读取器与受管进程范围**：`SubprocessCollectedOutputs` 暴露基于字节偏移的 `SubprocessOutputReader`（`readFrom(fromByte)`），确保多观察者互不抢占字节；`terminate()` 与 `waitForExit()` 作用于提供方管理的整个进程范围。
- **继承式 `./control` 协议**：[`src/control.ts`](src/control.ts) 保留 `SUBPROCESS_CONTROL_FD = 3` 与 `SUBPROCESS_CONTROL_ENV = 'GAME_AGENT_SUBPROCESS_CONTROL_FD'`，供私有运行器启动握手使用。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SubprocessRuntime` 抽象服务、`Context.subprocess` 类型扩展、`SENSITIVE_ENV_PATTERN` 与 `scrubbedParentEnv()` |
| [`src/types.ts`](src/types.ts) | `SubprocessSpawnSpec`、`SubprocessHandle`、`SubprocessTerminalHandle`、`SubprocessCollect` 与 `CollectedOutput` |
| [`src/error.ts`](src/error.ts) | `SUBPROCESS_ERROR_CODES`（7 个错误码）、`SubprocessError`、`SubprocessExecutableNotFoundError` 与 `subprocessSpawnFailure()` |
| [`src/control.ts`](src/control.ts) | `@game-agent/subprocess/control` 供子进程打开 FD-3 双工控制通道 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [子进程分组概览](../README.zh.md) — 对比抽象 seam、本地提供方与 Win32 库。
- [`@game-agent/subprocess-local`](../subprocess-local/README.zh.md) — `SubprocessRuntime` 的宿主机实现。
- [`@game-agent/shell`](../../shell/shell/README.zh.md) — 构建在 `ctx.subprocess` 之上的高层 `ctx.shell` seam。
- [`@game-agent/http-proxy`](../../util/http-proxy/src/index.ts) — 提供 `scrubbedParentEnv()` 使用的 `proxyEnvironmentForChild()`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash`、`@game-agent/tool-pwsh`、`@game-agent/tool-fs-search` 与 `@game-agent/terminal-bash`，`scrubbedParentEnv()` 防止运行时 API 密钥泄漏进模型驱动的命令，而 `CollectedOutput` 与 `SubprocessError` 规范化了有界工具输出与启动失败诊断。

#### KV Cache 影响

自身无直接影响；`@game-agent/subprocess` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 中核实：

- 仅提供抽象 `SubprocessRuntime` 类；运行时必须挂载诸如 `@game-agent/subprocess-local` 的具体提供方才能获得 `ctx.subprocess`。
- `SENSITIVE_ENV_PATTERN`（`/KEY|PASSWORD|SECRET|TOKEN/i`）按变量名启发式过滤宿主环境变量，除非通过 `spec.env` 显式透传。
- 不提供默认超时、工作目录或输出上限；调用方必须传入完整填充的 `SubprocessSpawnSpec` 与 `SubprocessTerminalSpawnSpec`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
