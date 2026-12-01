---
description: "基于 ctx.terminals PTY 会话、按归属者隔离的持久化 pwsh 工具，跨调用保留工作目录与环境变量。"
kind: "package-reference"
---

# @game-agent/tool-pwsh-persistent

[English](README.md) | 中文

## 概述

`@game-agent/tool-pwsh-persistent` 基于 `ctx.terminals`、`ctx.tools` 与 `ctx.workingDirectory` 注册按归属者隔离的持久化 `pwsh` 工具，是 `@game-agent/tool-bash-persistent` 的 PowerShell 对应包。每个 `Agent` 归属者独占一个交互式 PowerShell PTY 会话，当前路径与环境变量在连续调用间持续生效。命令按归属者串行排队，通过单行反引号转义的 `Invoke-Expression` 与 UUID 标记提取 `$LASTEXITCODE` / `$?`，并在超出 `maxOutputChars` 时截断。超时、中止或 Shell 退出会重置会话。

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

当 Windows 或 PowerShell agent（智能体）需要跨 `pwsh` 调用保留状态时，将 `@game-agent/tool-pwsh-persistent` 替代 `@game-agent/tool-pwsh`，并与 `@game-agent/terminal` 及配置了 `shellDialect: 'pwsh'` 的 `@game-agent/terminal-bash` 一同挂载。

### 何时选用

在需要 `Set-Location` 与 `$env:` 跨 `pwsh` 调用持续保留的场景中选用 `@game-agent/tool-pwsh-persistent`。若需要按调用指定 `workdir`、`ctx.jobs` 后台提升、`ctx.shellEnv` 或单次沙箱提权，请改用 `@game-agent/tool-pwsh`。

### 最小配置

所有 `Config` 字段均可选，`backendType` 默认为 `'shell'`：

```yaml
- id: tool-pwsh-persistent
  name: '@game-agent/tool-pwsh-persistent'
  config:
    backendType: shell
    timeoutMs: 300000
    maxOutputChars: 16000
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | 在 `ctx.terminals` 中注册的后端类型（须运行 `pwsh` 方言 PTY）。 |
| `timeoutMs` | `number` | `300000` | 单条命令墙钟超时上限（毫秒），超时后重置归属者的 PTY Shell。 |
| `maxOutputChars` | `number` | `16000` | 输出被 `<response clipped>` 截断前的最大字符数。 |
| `description` | `string` | `DEFAULT_DESCRIPTION` | 非空模型侧工具描述。 |

`Config`、`quoteForPwsh()` 与会话重置语义见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **`tool-bash-persistent` 的 PowerShell 孪生实现**：共享按 `Agent` 懒创建的 `WeakMap`/`Map` PTY 生命周期、`25` ms 轮询循环、`stdin_read` 提前返回以及 `owner.onDispose()` / fiber 销毁清理逻辑。
- **单物理行 `Invoke-Expression` 帧包装**：`quoteForPwsh()` 转义反引号、双引号、`$`、换行（`` `n ``）与 `ESC`（`` `e ``），使多行 PowerShell 脚本在单物理行内发送以避免 PSReadLine 折行，通过 `Write-Output` 输出 UUID `start`/`end` 标记并捕获 `$LASTEXITCODE` 或 `$?`，随后从输出中剥离回显的包装文本；非零退出附加 `[exit code: N]`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、`quoteForPwsh()`、`wrapCommand()` 与 `pwsh` 工具 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `tool-pwsh-persistent`、`tool-pwsh` 与 `tool-bash-persistent`。
- [`@game-agent/terminal`](../../terminal/terminal/README.zh.md) — 本包消费的按归属者隔离 `ctx.terminals` PTY 服务。
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.zh.md) — 支持 `shellDialect: 'pwsh'` 的 PTY 后端。
- [`@game-agent/tool-pwsh`](../tool-pwsh/README.zh.md) — 支持 `ctx.jobs`、`ctx.shellEnv` 与 Windows 沙箱提权的独立进程方案。

-----

<a id="model-experience"></a>
## 模型体验

### `pwsh`（持久化）

#### 模型看到什么

模型看到仅含单参数 `command` 的 `pwsh` 工具（无 `workdir`、`timeoutMs`、`run_in_background` 或 `sandbox_permissions`），且本插件不注入额外 `ctx.systemPrompt` 提示词段。非零退出附加 `[exit code: N]` 而退出码 `0` 省略标记；超时与退出后会附带重置说明。

#### Token 影响

`maxOutputChars`（默认 `16000`）对超长输出附加 `<response clipped>`（提示使用 `Select-String`），并在终端回滚丢弃前缀行时附带警告。

#### KV Cache 影响

工具名称、描述（`Config.description`）与单参数 schema 在插件生命周期内完全静态，可保持提示词前缀缓存稳定。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 必须依赖归属 `exec.agent` 会话（无 agent 调用抛出 `ToolContextUnavailableError`），且与 `@game-agent/tool-pwsh` 共用 `'pwsh'` 工具名（二者在同一 `ctx.tools` 注册表中互斥）。
- 要求所配置的 `ctx.terminals` `backendType`（如 `@game-agent/terminal-bash`）启用 `shellDialect: 'pwsh'`；若指向 POSIX `bash` 后端则命令语法将报错。
- 不支持按调用指定 `workdir`、`run_in_background`、`timeoutMs` 参数、`ctx.shellEnv` 按次刷新或 `sandbox_permissions` 提权，且超时或中止会重置会话。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
