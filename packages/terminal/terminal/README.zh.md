---
description: "管理按归属者隔离的 PTY 会话、后端注册、互斥发送、读取、信号与清理的 ctx.terminals TerminalSessionService 注册表。"
kind: "package-reference"
---

# @game-agent/terminal

[English](README.md) | 中文

## 概述

`@game-agent/terminal` 提供 `ctx.terminals`（`TerminalSessionService`），一个用于托管可替换持久化 PTY 后端（`TerminalBackend`）的进程内注册表。它签发 `TerminalSessionId`，在 `spawn()`、`startSend()`、`read()`、`signal()`、`kill()` 与 `list()` 上执行严格的 `Agent` 归属权校验，无发布空窗地跟踪创建中会话（`hasOwnerActivity()`），限制同一会话同时仅允许一个活跃发送（`SEND_ACTIVE`），并在归属者或服务释放时等待后端完全停稳。运行时需配合挂载 `@game-agent/terminal-bash` 等后端以提供会话类型（如 `'shell'`）。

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

当工具或宿主控制器需要创建持久化 PTY 会话时，将 `@game-agent/terminal` 与后端插件（`@game-agent/terminal-bash`）一同挂载。

### 何时选用

每当 `@game-agent/tool-bash-persistent`、`@game-agent/tool-pwsh-persistent` 或终端 API 控制器注入 `terminals` 时挂载 `@game-agent/terminal`。它负责会话生命周期与权限隔离，而将具体 PTY 创建与终端仿真委托给已注册的 `TerminalBackend` 提供方。

### 最小配置

`TerminalSessionService` 不带插件 `Config`，直接挂载即可：

```yaml
- id: terminal
  name: '@game-agent/terminal'
```

`TerminalSessionService`、`TerminalBackend` 与全部 15 个 `TerminalErrorCode` 见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts) 与 [`src/error.ts`](src/error.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **按 effect 绑定后端与精确归属隔离**：`registerBackend()` 将每个 `TerminalBackend` 绑定到注册上下文的 fiber（重复注册抛出 `DUPLICATE_BACKEND`）。会话记录精确的 `Agent` 引用（跨 agent 访问抛出 `FOREIGN_SESSION`，同归属者重名抛出 `DUPLICATE_NAME`）。
- **无空窗创建与回滚**：`spawn()` 在调用 `backend.spawn()` 之前预先占位可选名称与 `PendingSpawn`，使 `hasOwnerActivity(owner)` 在整个创建窗口期间持续返回 `true`；一旦归属者提前释放（`owner.onDispose()`），系统会取消未发布创建或回滚已创建资源（清理失败时抛出携带 `CLEANUP_FAILED` 的 `TerminalBackendCleanupError`）。
- **互斥发送与可等待关闭**：`startSend()` 强制单会话最多一个活跃 `TerminalSendOperation`（否则抛出 `SEND_ACTIVE`）；`kill()` 与 `disposeAll()` 通过 `record.closing` 合并并发关闭并等待后端完全停稳。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `TerminalSessionService`（`ctx.terminals`）、`TerminalSessionId()`、归属权校验与释放清理 |
| [`src/types.ts`](src/types.ts) | `TerminalBackend`、`TerminalBackendSession`、`TerminalSendOperation`、`TerminalWaitReason` 与 `TerminalSignal` |
| [`src/error.ts`](src/error.ts) | `TerminalErrorCode`（15 个错误码）、`TerminalError` 与 `TerminalBackendCleanupError` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [终端分组概览](../README.zh.md) — 介绍 `terminal/` 分组。
- [`@game-agent/terminal-bash`](../terminal-bash/README.zh.md) — 注册 `'shell'` 类型的本地 `bash`/`pwsh` `TerminalBackend`。
- [`@game-agent/tool-bash-persistent`](../../shell/tool-bash-persistent/README.zh.md) — 消费 `ctx.terminals` 执行有状态 `bash` 命令。
- [`@game-agent/tool-pwsh-persistent`](../../shell/tool-pwsh-persistent/README.zh.md) — 消费 `ctx.terminals` 执行有状态 `pwsh` 命令。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash-persistent` 与 `@game-agent/tool-pwsh-persistent`，`TerminalSessionService` 提供按 agent 隔离的 PTY 会话、回滚分页读取（`read()`）与 `TerminalError` 诊断，自身不直接注册工具或提示词。

#### KV Cache 影响

自身无直接影响；`@game-agent/terminal` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 中核实：

- 本身不注册任何内置 PTY 后端；未同时挂载 `@game-agent/terminal-bash` 等后端插件时，创建会话会以 `NO_BACKEND` 失败。
- 每个 PTY 会话同一时刻仅允许一个活跃 `startSend()` 操作（重叠发送会以 `SEND_ACTIVE` 拒绝）。
- 会话仅存在于内存中且绑定存活的 `Agent` 实例；agent 或服务销毁时会话即关闭，无法跨进程重启恢复。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
