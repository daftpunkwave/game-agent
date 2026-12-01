---
description: "基于 ctx.terminals PTY 会话、按归属者隔离的持久化 bash 工具，跨调用保留工作目录与环境变量。"
kind: "package-reference"
---

# @game-agent/tool-bash-persistent

[English](README.md) | 中文

## 概述

`@game-agent/tool-bash-persistent` 基于 `ctx.terminals`、`ctx.tools` 与 `ctx.workingDirectory` 注册按归属者隔离的持久化 `bash` 工具。每个 `Agent` 归属者独占一个交互式 PTY Shell 会话，当前工作目录与导出的环境变量会在连续工具调用间保留。命令按归属者串行排队，通过单行 UUID 标记包装提取 `[Command finished with exit code N]`，并在超出 `maxOutputChars` 时截断。发生超时、中止或 Shell 退出时，会话会被重置并提示模型下次调用将重新开始。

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

当 agent（智能体）需要跨调用保留状态的有状态交互式 bash 会话时，将 `@game-agent/tool-bash-persistent` 替代 `@game-agent/tool-bash`，并与 `@game-agent/terminal` 和 `@game-agent/terminal-bash` 一同挂载。

### 何时选用

在预期 `cd` 与 Shell 变量跨 `bash` 工具调用持续生效的评测或工作流中选用 `@game-agent/tool-bash-persistent`。若需要按调用指定 `workdir`、`run_in_background`、`ctx.jobs` 后台提升、`ctx.shellEnv` 或单次沙箱提权，请使用 `@game-agent/tool-bash`。

### 最小配置

所有 `Config` 字段均可选，`backendType` 默认为 `'shell'`：

```yaml
- id: tool-bash-persistent
  name: '@game-agent/tool-bash-persistent'
  config:
    backendType: shell
    timeoutMs: 300000
    maxOutputChars: 16000
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | 在 `ctx.terminals` 中注册的用于启动每归属者 PTY 会话的后端类型。 |
| `timeoutMs` | `number` | `300000` | 单条命令墙钟超时上限（毫秒），超时后重置归属者的 PTY Shell。 |
| `maxOutputChars` | `number` | `16000` | 输出被 `<response clipped>` 截断前的最大字符数。 |
| `description` | `string` | `DEFAULT_DESCRIPTION` | 非空模型侧工具描述。 |

`Config`、标记帧包装与按归属者生命周期清理见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **按归属者懒加载 PTY 生命周期**：`persistentShells()` 通过 `ctx.terminals.spawn()` 为每个 `Agent` 分配一个 `TerminalSessionId`，注册 `owner.onDispose()` 在 agent 结束时终止 PTY，并在插件 fiber 销毁时清理全部存活会话。
- **单物理行随机标记包装**：`queues` 按 `Agent` 串行化命令；`wrapCommand()` 使用 ANSI-C `$'...'` 转义把命令压缩到单行并用 UUID `start`/`end` 标记包裹（`eval -- ...`），防止交互式 bash 打印 `PS2` 提示符泄漏标记源码，随后每 `25` ms 轮询 `ctx.terminals.startSend()` 与 `ctx.terminals.read()` 直至出现结束标记、Shell 读取标准输入（`stdin_read`）、进程退出或触发 `timeoutMs`。
- **超时、中止或退出后重置**：任何命令超时（`PERSISTENT_BASH_TIMEOUT`）、调用中止或 Shell 进程退出都会终止并移除当前会话，并附带 `SHELL_RESET_MESSAGE` 告知模型工作目录与环境已被重置。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、`persistentShells()`、`wrapCommand()` 与 `bash` 工具 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比持久化 PTY 工具与无状态 `tool-bash`。
- [`@game-agent/terminal`](../../terminal/terminal/README.zh.md) — 本包消费的按归属者隔离 `ctx.terminals` PTY 服务。
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.zh.md) — 默认 `'shell'` PTY 后端，支持 `bash` 与 `pwsh` 方言。
- [`@game-agent/tool-bash`](../tool-bash/README.zh.md) — 支持 `ctx.jobs`、`ctx.shellEnv` 与沙箱提权的独立进程方案。

-----

<a id="model-experience"></a>
## 模型体验

### `bash`（持久化）

#### 模型看到什么

模型看到仅含单参数 `command` 的 `bash` 工具（无 `workdir`、`timeoutMs`、`run_in_background` 或 `sandbox_permissions`），且本插件不注入额外 `ctx.systemPrompt` 提示词段。结果包含命令输出与 `[Command finished with exit code N]`（或超时、退出与重置提示标记）。

#### Token 影响

`maxOutputChars`（默认 `16000`）对超长回滚缓冲附加 `<response clipped>` 裁剪，并在终端回滚丢弃早期输出前缀时附加警告。

#### KV Cache 影响

工具名称、描述（`Config.description`）与单参数 schema 在插件生命周期内完全静态，有利于保持前缀缓存稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 必须依赖归属 `exec.agent` 会话（无 agent 调用抛出 `ToolContextUnavailableError`），且与 `@game-agent/tool-bash` 共用 `'bash'` 工具名（二者在同一 `ctx.tools` 注册表中互斥）。
- 不支持按调用指定 `workdir`、`run_in_background`、`timeoutMs` 参数、`ctx.shellEnv` 按次刷新或 `sandbox_permissions` 提权。
- 任意命令超时、中止或 `stdin_read` 中断会重置 Shell（丢失 `cd` 与导出变量）或在子进程等待交互式输入时立即截断返回部分输出。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
