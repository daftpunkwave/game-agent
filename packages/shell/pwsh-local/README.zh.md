---
description: "通过 ctx.subprocess 运行 pwsh -NoLogo -NoProfile -NonInteractive -Command 并固定 UTF-8 输出的 PwshLocalExecutor 提供方。"
kind: "package-reference"
---

# @game-agent/pwsh-local

[English](README.md) | 中文

## 概述

`@game-agent/pwsh-local` 通过在 `ctx.subprocess` 上启动 `pwsh -NoLogo -NoProfile -NonInteractive -Command <ENCODING_PREAMBLE><command>` 实现 `ctx.shell`（`PwshLocalExecutor`）。当未指定 `pwshPath` 时，它会按顺序探测 PowerShell 7、`PATH`（含 Microsoft Store 应用别名）与 Windows PowerShell 5.1，为旧版 Windows PowerShell 注入 UTF-8 输出前导语句，设置 `NO_COLOR=1` 与分页器覆盖，并与 `@game-agent/bash-local` 共享可热更新的超时、输出与 spill 预算。`PwshLocalExecutor` 不执行沙箱隔离（`sandboxMode` 为 `undefined`）；需要 ACL 隔离的 Windows profile 应改用 `@game-agent/pwsh-sandbox`。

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

当 PowerShell 命令应在本地执行且无需沙箱隔离时，将 `@game-agent/pwsh-local` 与 `@game-agent/subprocess` 一并挂载。

### 何时选用

仅在无需操作系统沙箱的可信 Windows 或跨平台 PowerShell 环境中，或作为 `@game-agent/pwsh-sandbox` 的基类时选用 `@game-agent/pwsh-local`。对于受限 Windows 部署（如 `@game-agent/base` 在 `win32` 上的配置），请挂载 `@game-agent/pwsh-sandbox`。

### 最小配置

所有 `Config` 字段均支持 `Volatile` 热更新且为可选；省略 `pwshPath` 将自动探测 `pwsh.exe` 或 `powershell.exe`：

```yaml
- id: pwsh-local
  name: '@game-agent/pwsh-local'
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
| `pwshPath` | `string \| undefined`（volatile） | `undefined`（由 `resolvePwshPath()` 解析） | 显式指定的 PowerShell 可执行文件路径，覆盖自动探测。 |

`PwshLocalExecutor`、`ENCODING_PREAMBLE` 与 `candidatePwshPaths()` 见 [`src/index.ts`](src/index.ts) 与 [`src/resolve.ts`](src/resolve.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **可执行文件探测**：[`src/resolve.ts`](src/resolve.ts) 在 `win32` 上依次探测 `ProgramFiles\PowerShell\7\pwsh.exe`、`PATH` 目录（使用 `lstatSync` 以避免读取 Microsoft Store 执行别名时触发 `EACCES`）与 `WindowsPowerShell\v1.0\powershell.exe`，未命中时回退至 `pwsh`。动态修改 `pwshPath` 会在下次读取属性时重新解析。
- **UTF-8 输出锁定与环境覆盖**：`argv()` 在第 1 行前拼接 `ENCODING_PREAMBLE`（`[Console]::OutputEncoding = ...; $OutputEncoding = ...; `），避免 Windows PowerShell 5.1 输出 OEM 代码页导致乱码。`ENV_OVERRIDES` 省略 POSIX 的 `TERM=dumb`，仅设置 `NO_COLOR=1`、`PAGER=cat` 与 `GIT_PAGER=cat`。
- **子类扩展钩子**：受保护的 `argv()` 与 `executeArgv()` 允许 `@game-agent/pwsh-sandbox` 将完整 `pwsh` 参数向量交由 `ctx.sandbox.confine()` 包装。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `PwshLocalExecutor`（`inject = ['subprocess']`）、`Config`、`ENCODING_PREAMBLE`、`ENV_OVERRIDES` 与 `executeArgv()` |
| [`src/resolve.ts`](src/resolve.ts) | 无外部依赖的 `candidatePwshPaths()` 与 `resolvePwshPath()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `pwsh-local` 与 `pwsh-sandbox`、`bash-local`。
- [`@game-agent/shell`](../shell/README.zh.md) — 此处实现的 `ShellExecutor` 服务约定。
- [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.zh.md) — 继承 `PwshLocalExecutor` 并通过 `ctx.sandbox` 隔离命令。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 负责子进程组、输出 spill 与终止升级。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-pwsh` 保证 UTF-8 流输出、禁用 ANSI 颜色与分页器、施加超时与输出上限，并提供增量 stdout/stderr 读取。

#### KV Cache 影响

自身无直接影响；`@game-agent/pwsh-local` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/resolve.ts`](src/resolve.ts) 中核实：

- 不提供操作系统沙箱隔离（`sandboxMode` 为 `undefined`，`ShellExecSpec.sandboxPolicy` 会被忽略）。
- 每次 `execute()` 都启动全新的 PowerShell 进程，工作目录切换与 `$env:` 修改不会跨调用保留（有状态会话请使用 `@game-agent/tool-pwsh-persistent`）。
- 在第 1 行前拼接 `ENCODING_PREAMBLE` 虽保留了多行脚本的后续行号，但第 1 行的语法错误会出现在前导语句之后。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
