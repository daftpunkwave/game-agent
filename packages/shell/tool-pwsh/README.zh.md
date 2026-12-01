---
description: "基于 ctx.shell 的面向模型 pwsh 工具，支持 Windows PowerShell 执行、通过 ctx.jobs 转入后台与 Windows 沙箱提权。"
kind: "package-reference"
---

# @game-agent/tool-pwsh

[English](README.md) | 中文

## 概述

`@game-agent/tool-pwsh` 基于 `ctx.shell`、`ctx.shellEnv`、`ctx.workingDirectory` 与 `ctx.systemPrompt` 注册面向模型的 `pwsh` 工具，是 `@game-agent/tool-bash` 的 PowerShell 孪生包。每次调用都在全新的 `pwsh -Command` 进程中执行，并注入 `$env:GAME_AGENT_*` 变量与会话工作目录。与 `tool-bash` 一样，挂载 `ctx.jobs` 时支持 `run_in_background` 与 `promoteOnTimeout`；当 `ctx.shell.sandboxMode` 有定义时，工具还会暴露 `sandbox_permissions` / `justification` 及 Windows `ConstrainedLanguage` 与命名管道限制说明。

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

将 `@game-agent/tool-pwsh` 与 PowerShell `ctx.shell` 提供方（`@game-agent/pwsh-sandbox` 或 `@game-agent/pwsh-local`）、`@game-agent/shell-env` 以及可选的 `@game-agent/jobs` + `@game-agent/tool-jobs` 一同挂载。

### 何时选用

在 Windows（`win32`）部署中（`@game-agent/base` 在 `process.platform === 'win32'` 时默认启用）需要按次执行 PowerShell 命令、支持后台提升与 Windows 沙箱提权时选用 `@game-agent/tool-pwsh`。需要跨调用保留状态的有状态 PowerShell PTY 会话时选用 `@game-agent/tool-pwsh-persistent`，POSIX 主机请选用 `@game-agent/tool-bash`。

### 最小配置

`@game-agent/base` 在 `win32` 平台以默认配置（`enableRunInBackground: true`、`promoteOnTimeout: true`）启用 `tool-pwsh`：

```yaml
- id: tool-pwsh
  name: '@game-agent/tool-pwsh'
  config:
    enableRunInBackground: true
    promoteOnTimeout: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enableRunInBackground` | `boolean` | `true` | 当挂载 `ctx.jobs` 时暴露 `run_in_background`；设为 `false` 会移除该参数并拒绝 `run_in_background: true`。 |
| `promoteOnTimeout` | `boolean` | `true` | 前台命令超时时转为 `ctx.jobs` 后台任务而非终止（需同时具备 `ctx.jobs` 与 `enableRunInBackground: true`）。 |

Schema、`JobKindMap['pwsh']` 与 PowerShell 输出渲染见 [`src/index.ts`](src/index.ts)、[`src/background.ts`](src/background.ts) 与 [`src/render.ts`](src/render.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **PowerShell 方言与 `tool-bash` 镜像**：采用与 `@game-agent/tool-bash` 一致的 `ctx.inject(['jobs'], ...)` 动态重注册、`ctx.jobs.start({ kind: 'pwsh', ... })` 等待与提升流程以及 `ctx.shellEnv.collect(exec)` 叠加机制，同时使用 `path.resolve()` 解析原生 Windows `workdir`。
- **Schema 中的 Windows 沙箱提示**：当 `ctx.shell.sandboxMode` 有定义时，`pwshDescription(true)` 会追加说明，提示 `read-only` 下运行于 `ConstrainedLanguage` 模式、`workspace-write` 下运行于 `FullLanguage` 模式，以及在 Windows ACL 沙箱内派生管道子进程时的命名管道 `EPERM` 边界。
- **结果渲染**：[`src/render.ts`](src/render.ts) 格式化 stdout、`--- stderr ---`、spill 路径、`[exit code: N]` 与 `[sandbox: ...]` 标记，与 `@game-agent/shell` 的 `parseExitStatus()` 保持兼容。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、参数校验、`JobKindMap` 扩展与 `pwsh` 工具 |
| [`src/background.ts`](src/background.ts) | `processJob()`、`processSources()`、`processOutcome()` 与 `ringDelta()`，桥接 `ShellExecution` 与 `ctx.jobs` |
| [`src/render.ts`](src/render.ts) | `renderPwshResult()`、`renderPwshPromoted()` 与 `renderPwshJobRead()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `tool-pwsh`、`tool-pwsh-persistent` 与 `tool-bash`。
- [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.zh.md) — 与 `tool-pwsh` 配合的沙箱隔离 PowerShell `ctx.shell` 提供方。
- [`@game-agent/shell`](../shell/README.zh.md) — `ctx.shell` 约定与 `parseExitStatus()`。
- [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.zh.md) — 管理被提升或后台运行的 `pwsh` 任务的 `job_output`、`job_list` 与 `job_kill` 工具。

-----

<a id="model-experience"></a>
## 模型体验

### `pwsh`

#### 模型看到什么

模型看到 `pwsh` 工具（含 `description`、`command`、可选 `timeoutMs`、`workdir`、条件性 `run_in_background` 与条件性 `sandbox_permissions` / `justification`）以及 `tool:pwsh` 系统提示词段（解释 `[exit code: N]` 标记与 Windows 强制终止退出码 `1` 语义）。在启用沙箱执行器时，工具描述还会列出 `ConstrainedLanguage` 与命名管道 `EPERM` 边界。

#### Token 影响

执行器输出上限（`pwsh-local` 默认每流 `maxOutputBytes: 64000`）与 `ctx.jobs` 环形上限限制内联命令输出，并将超限输出写入 spill 文件。

#### KV Cache 影响

只要 `ctx.jobs` 与 `ctx.shell` 组合保持不变，`tool:pwsh` 提示词段与 `pwsh` 参数 schema 均保持静态，有助于跨轮次前缀缓存命中。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 每次调用都会启动新的 `pwsh -Command` 进程，目录切换与 `$env:` 赋值不会跨调用保留（`tool-pwsh` 与 `tool-pwsh-persistent` 同名注册 `pwsh`，不能同时挂载）。
- 与 `tool-bash` 不同（后者在重复当前 `effectiveMode` 时跳过配对校验），`validatePwshArgs()` 直接调用 `validateEscalationArgs()`，只要传入 `sandbox_permissions` 就必须附带有效的 `justification`。
- `pwshDescription(true)` 默认把任意启用沙箱的 `ctx.shell` 视作 Windows ACL 沙箱（`read-only` 下的 `ConstrainedLanguage` 与子进程管道 `EPERM`）；若在非 Windows 上挂载沙箱化 `pwsh`，仍会显示这段 Windows 提示文本。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
