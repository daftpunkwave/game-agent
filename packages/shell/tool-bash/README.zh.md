---
description: "基于 ctx.shell 的面向模型 bash 工具，支持前台执行、通过 ctx.jobs 转入后台、shell-env 注入与沙箱提权。"
kind: "package-reference"
---

# @game-agent/tool-bash

[English](README.md) | 中文

## 概述

`@game-agent/tool-bash` 基于 `ctx.shell`、`ctx.shellEnv`、`ctx.workingDirectory` 与 `ctx.systemPrompt` 注册面向模型的 `bash` 工具。每次调用都会启动一个全新的 `bash -c` 进程，并注入可信 `GAME_AGENT_*` 变量与会话工作目录。当挂载 `ctx.jobs` 且 `enableRunInBackground` 为 `true` 时，显式传入 `run_in_background` 会立即返回 `jobId`，超时前未结束的前台命令在 `promoteOnTimeout` 为 `true` 时会转为后台任务继续运行而非直接被终止。若 `ctx.shell.sandboxMode` 有定义，工具会暴露 `sandbox_permissions` / `justification` 提权参数并经由 `ctx.approval` 审批。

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

将 `@game-agent/tool-bash` 与 `ctx.shell` bash 提供方（`@game-agent/bash-sandbox` 或 `@game-agent/bash-local`）、`@game-agent/shell-env` 以及可选的 `@game-agent/jobs` + `@game-agent/tool-jobs` 一同挂载。

### 何时选用

在需要按次启动 `bash -c` 进程、支持 `ctx.jobs` 超时转后台与单次沙箱提权的 POSIX 部署中选用 `@game-agent/tool-bash`。若模型需要跨调用保留状态的有状态 PTY Shell，请改用 `@game-agent/tool-bash-persistent`；Windows 平台请使用 `@game-agent/tool-pwsh`。

### 最小配置

`@game-agent/base` 在非 Windows 平台（`process.platform !== 'win32'`）以默认参数（`enableRunInBackground: true`、`promoteOnTimeout: true`）启用 `tool-bash`：

```yaml
- id: tool-bash
  name: '@game-agent/tool-bash'
  config:
    enableRunInBackground: true
    promoteOnTimeout: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `enableRunInBackground` | `boolean` | `true` | 当挂载 `ctx.jobs` 时暴露 `run_in_background`；设为 `false` 会移除该参数并拒绝 `run_in_background: true`。 |
| `promoteOnTimeout` | `boolean` | `true` | 前台命令超时时转为 `ctx.jobs` 后台任务而非终止（需同时具备 `ctx.jobs` 与 `enableRunInBackground: true`）。 |

Schema、后台任务钩子与输出格式见 [`src/index.ts`](src/index.ts)、[`src/background.ts`](src/background.ts) 与 [`src/render.ts`](src/render.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **动态感知 `ctx.jobs` 重注册**：当 `enableRunInBackground` 为 `true` 时，`apply()` 先注册纯前台版 `bash` 工具，一旦 `ctx.inject(['jobs'], ...)` 激活便替换为支持后台任务的变体；若 `ctx.jobs` 卸载而 `tool-bash` 仍活跃，则自动恢复纯前台版注册。
- **基于后台任务的前台等待与提升**：当存在 `ctx.jobs` 且开启 `promoteOnTimeout` 时，前台调用以 `onExpiry: 'none'` 通过 `ctx.jobs.start()` 注册并等待 `registry.wait(id, timeoutMs)`。命令在超时前结束会立即清理记录；若超时仍在运行，则执行一次消费式 `registry.read()` 构造提升结果并把 `jobId` 交给模型供 `job_output` / `job_kill` 后续操作。
- **沙箱提权与拒绝渲染**：若 `ctx.shell.sandboxMode` 有定义，插件加载时强制要求 `ctx.sandboxPolicy`；`approveEscalation()` 通过 `ctx.approval` 门控更宽权限请求，[`src/render.ts`](src/render.ts) 负责附加 `[exit code: N]`、`[killed by signal: X]`、`[timed out after N ms]` 与 `[sandbox: ...]` 标记。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口（`name`、`inject`、`Config`、`apply`）、参数校验、任务接线与 `bash` 工具定义 |
| [`src/background.ts`](src/background.ts) | `processJob()`、`processSources()`、`processOutcome()` 与 `ringDelta()`，桥接 `ShellExecution` 与 `ctx.jobs` |
| [`src/render.ts`](src/render.ts) | `renderResult()`、`renderPromoted()`、`renderJobRead()` 与 `parseExitStatus` 重导出 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `tool-bash`、`tool-bash-persistent` 与 `tool-pwsh`。
- [`@game-agent/shell`](../shell/README.zh.md) — `ctx.shell` 服务约定与 `parseExitStatus()`。
- [`@game-agent/bash-sandbox`](../bash-sandbox/README.zh.md) — 与 `tool-bash` 配合的沙箱隔离 `ctx.shell` 提供方。
- [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.zh.md) — 管理被提升或后台运行的 bash 任务的 `job_output`、`job_list` 与 `job_kill` 工具。

-----

<a id="model-experience"></a>
## 模型体验

### `bash`

#### 模型看到什么

模型看到 `bash` 工具（包含 `description`、`command`、可选 `timeoutMs`、`workdir`、条件性 `run_in_background` 以及条件性 `sandbox_permissions` / `justification`）及 `tool:bash` 系统提示词段（提醒检查 `[exit code: N]` 标记）。前台结果包含 stdout、可选 `--- stderr ---` 分节、截断/spill 路径与状态标记；后台或超时提升调用则返回 `jobId` 及初始输出增量。

#### Token 影响

底层执行器上限（`bash-local` 默认每流 `maxOutputBytes: 64000`）与 `ctx.jobs` 环形缓冲区限制控制内联输出体积，并将超限数据写入 spill 文件，避免提示词历史被终端日志撑爆。

#### KV Cache 影响

只要 `ctx.jobs` 与 `ctx.shell` 组合保持不变，`tool:bash` 提示词段与 `bash` 参数 schema 在整个会话期间保持静态，有利于跨轮次前缀缓存命中。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前约束已在 [`src/index.ts`](src/index.ts) 中核实：

- 每次调用都会启动新的 `bash -c` 进程，`cd` 与 Shell 变量不会跨调用保留（`tool-bash` 不能与 `tool-bash-persistent` 同时挂载在同一工具注册表上，否则工具名 `bash` 会冲突）。
- 在缺少 `ctx.jobs` + `@game-agent/tool-jobs` 时传入 `run_in_background: true` 会抛出 `ToolContextUnavailableError`；若 `ctx.jobs` 在启动时拒绝准入（例如超出归属者并发上限或缺少控制器），前台调用将直接回退为执行器超时终止而不会转入后台。
- 当 `ctx.shell.sandboxMode !== undefined` 时，插件加载即强依赖 `ctx.sandboxPolicy`，缺失会直接报错。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
