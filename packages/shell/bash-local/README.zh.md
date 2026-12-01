---
description: "通过 ctx.subprocess 运行 bash -c 并提供动态超时与 spill 预算配置的 LocalBashExecutor 提供方。"
kind: "package-reference"
---

# @game-agent/bash-local

[English](README.md) | 中文

## 概述

`@game-agent/bash-local` 通过在 `ctx.subprocess` 管理的子进程范围内执行 `bash -c <command>` 来实现 `ctx.shell`（`LocalBashExecutor`）。它对工作目录、超时、内存输出上限、spill 上限与终止宽限期提供可热更新（`Volatile`）的默认值与校验，注入非交互式环境变量覆盖（`NO_COLOR=1`、`TERM=dumb`、`PAGER=cat`、`GIT_PAGER=cat`），并运行融合超时/中止截止时间以做先因分类。`LocalBashExecutor` 不执行任何沙箱隔离（`sandboxMode` 为 `undefined`）；需要操作系统隔离时应挂载 `@game-agent/bash-sandbox`。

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

当 POSIX `bash` 命令应在本地直接运行且无需沙箱隔离时，将 `@game-agent/bash-local` 与 `@game-agent/subprocess` 一并挂载。

### 何时选用

仅在无需操作系统沙箱的可信本地环境，或作为 `@game-agent/bash-sandbox` 的基类时选用 `@game-agent/bash-local`。对于受限 POSIX 部署（包括 `@game-agent/base` 在非 Windows 平台上的默认配置），请改用 `@game-agent/bash-sandbox`。

### 最小配置

所有 `Config` 字段均支持 `Volatile` 热更新且带有默认值：

```yaml
- id: bash-local
  name: '@game-agent/bash-local'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `cwd` | `string \| undefined`（volatile） | `undefined`（解析时取 `process.cwd()`） | 省略 `request.workdir` 时的默认工作目录。 |
| `timeoutMs` | `number`（volatile） | `120000` | 默认前台命令超时时间（毫秒）。 |
| `maxTimeoutMs` | `number`（volatile） | `600000` | 单次调用超时覆盖的最大允许上限（毫秒）。 |
| `maxOutputBytes` | `number`（volatile） | `64000` | 溢出写入临时 spill 文件前的单流内存尾部上限。 |
| `maxSpillBytes` | `number`（volatile） | `67108864`（64 MiB） | 单流 spill 文件的最大字节上限。 |
| `graceMs` | `number`（volatile） | `3000` | 终止信号升级宽限期（毫秒，不超过 `MAX_TIMER_DELAY_MS`）。 |

`LocalBashExecutor`、`ENV_OVERRIDES` 与 `assertServiceableBashConfig()` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **子进程委托与动态配置**：`resolve()` 通过 `assertServiceableBashConfig()` 校验 `Config` 并裁剪 `timeoutMs`，`execute()` 则通过 `ctx.subprocess` 启动 `['bash', '-c', spec.command]`，确保即使执行器单独重载，后台运行中的进程仍由 `ctx.subprocess` 托管。
- **环境变量分层合并**：`spawnSpec()` 按 `{ ...ENV_OVERRIDES, ...spec.env, ...spec.gameAgentEnv }` 构造显式环境，确保受管 `GAME_AGENT_*` 优先级高于调用方键值，同时由 `ctx.subprocess` 清除宿主凭据与残留变量。
- **融合截止时间与子类扩展钩子**：`executeArgv()` 为 `protected` 方法，使 `@game-agent/bash-sandbox` 可以用受限运行器 argv 替换 `['bash', '-c', command]`，同时完整保留 `BASH_TIMEOUT` 与调用方中止的先因判定、流收集与 `onProcessDone` 钩子。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalBashExecutor`（`inject = ['subprocess']`）、`Config`、`ENV_OVERRIDES` 与 `executeArgv()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `bash-local` 与 `bash-sandbox`、`pwsh-local` 及 Shell 工具。
- [`@game-agent/shell`](../shell/README.zh.md) — 此处实现的 `ShellExecutor` 服务约定。
- [`@game-agent/bash-sandbox`](../bash-sandbox/README.zh.md) — 继承 `LocalBashExecutor` 并通过 `ctx.sandbox` 包装命令。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 负责子进程组、输出 spill 与终止升级。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash` 设置 `NO_COLOR=1`、`TERM=dumb`、`PAGER=cat`、`GIT_PAGER=cat`，施加输出与超时上限，并提供增量 stdout/stderr 读取。

#### KV Cache 影响

自身无直接影响；`@game-agent/bash-local` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 中核实：

- 不提供操作系统沙箱隔离（`sandboxMode` 为 `undefined`，`ShellExecSpec` 上的 `sandboxPolicy` 会被忽略）。
- 每次 `execute()` 都启动全新 `bash -c` 进程，`cd` 与导出的环境变量不会跨调用保留（有状态会话请使用 `@game-agent/tool-bash-persistent`）。
- 要求 `ctx.subprocess` 执行环境中存在可通过 `PATH` 解析到的 `bash` 可执行文件。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
