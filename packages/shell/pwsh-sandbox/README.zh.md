---
description: "通过 ctx.sandbox 与 ctx.sandboxPolicy 隔离 pwsh 调用并区分策略拒绝与运行器故障的 SandboxPwshExecutor 提供方。"
kind: "package-reference"
---

# @game-agent/pwsh-sandbox

[English](README.md) | 中文

## 概述

`@game-agent/pwsh-sandbox` 继承 `@game-agent/pwsh-local` 实现 `ctx.shell`（`SandboxPwshExecutor`），依据 `ctx.sandboxPolicy` 解析的按调用策略通过 `ctx.sandbox` 隔离 PowerShell 命令。在 Windows（`win32`）上，`ctx.sandbox` 解析为 ACL `WRITE_RESTRICTED` 运行器链（`@game-agent/sandbox-windows-acl`）。与 `@game-agent/bash-sandbox` 相同，它按进程保存运行器特征直至结算，从而区分真实策略拒绝（`sandbox.denied`）与运行器故障（前台抛出 `SandboxUnavailableError`、后台标记 `runnerFailed`），`danger-full-access` 则无包装运行。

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

在挂载 `@game-agent/sandbox` 与 `@game-agent/sandbox-policy` 时，用 `@game-agent/pwsh-sandbox` 替换 `@game-agent/pwsh-local`。

### 何时选用

在 Windows（`win32`）profile 中只要需要操作系统级写入隔离执行 PowerShell 命令（`@game-agent/base` 在 `win32` 平台默认如此），就应选用 `@game-agent/pwsh-sandbox`。非 Windows 平台请使用 `@game-agent/bash-sandbox`。

### 最小配置

`SandboxPwshExecutor` 原样继承 `@game-agent/pwsh-local` 的 `Config`；沙箱默认策略由 `ctx.sandboxPolicy` 管理：

```yaml
- id: pwsh-sandbox
  name: '@game-agent/pwsh-sandbox'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

全部七个 `Volatile` 配置字段（`cwd`、`timeoutMs`、`maxTimeoutMs`、`maxOutputBytes`、`maxSpillBytes`、`graceMs`、`pwshPath`）见 [`@game-agent/pwsh-local`](../pwsh-local/README.zh.md)，`SandboxPwshExecutor` 实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **`bash-sandbox` 的 PowerShell 孪生实现**：`resolve()` 写入 `request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()`。在 `read-only` 或 `workspace-write` 下，`execute()` 向 `executeArgv()` 传入异步准备回调，调用 `ctx.sandbox.confine(this.argv(spec), policy, signal)` 对完整 `pwsh -NoLogo -NoProfile -NonInteractive -Command <ENCODING_PREAMBLE><command>` 参数向量施加隔离。
- **按进程诊断归属**：`processFacts` 按运行进程实例记录 `denialSignatures`、`runnerFailureRules`、`enforcement` 与 `runnerProgram`，直至 `onProcessDone()` 或 `result()` 结算。
- **运行器故障与策略拒绝分类**：[`src/helpers.ts`](src/helpers.ts) 严格镜像 `@game-agent/bash-sandbox`，确保沙箱运行器损坏时在前台抛出 `SandboxUnavailableError` 或在后台标记 `runnerFailed: true`，不误报为策略拒绝。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxPwshExecutor`（`inject = ['subprocess', 'sandbox', 'sandboxPolicy']`）与 `onProcessDone()` |
| [`src/helpers.ts`](src/helpers.ts) | `isRunnerSpawnFailure()`、`classifyDenial()`、`classifyRunnerFailure()` 与 `matchesSignature()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `pwsh-sandbox` 与 `pwsh-local`、`bash-sandbox`。
- [`@game-agent/pwsh-local`](../pwsh-local/README.zh.md) — 提供 `Config`、`ENCODING_PREAMBLE` 与 `argv()` 的基类。
- [`@game-agent/sandbox-windows-acl`](../../sandbox/sandbox-windows-acl/README.zh.md) — 在 `win32` 上支撑 `ctx.sandbox` 的 Windows ACL 受限令牌运行器。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 解析 `SandboxExecutionPolicy` 与 `defaultMode`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-pwsh`，暴露 `sandboxMode` 会触发工具声明 `sandbox_permissions` / `justification` 与 Windows ConstrainedLanguage / 命名管道说明，`result.sandbox` 则驱动 `[sandbox: ...]` 标记。

#### KV Cache 影响

自身无直接影响；`@game-agent/pwsh-sandbox` 不注册系统提示词，不过暴露 `sandboxMode` 会使 `tool-pwsh` 静态包含提权参数与沙箱说明。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/helpers.ts`](src/helpers.ts) 中核实：

- 必须同时挂载 `ctx.sandbox` 与 `ctx.sandboxPolicy`；运行器缺失或失败时快速失败并抛出 `SandboxUnavailableError`（`SANDBOX_UNAVAILABLE`）或标记 `runnerFailed: true`，绝不回退为无沙箱执行。
- 在 Windows（`win32`）下，`windows-acl` 强制级别为 `'partial'`（仅约束文件写入，读取、网络与进程可见性保持开放；子进程使用 `stdio: 'pipe'` 打开命名管道会触发 `EPERM`，且 `read-only` 会触发 PowerShell `ConstrainedLanguage` 模式）。
- 仅隔离单次非交互 PowerShell 进程；持久化 PTY 会话由 `@game-agent/terminal-bash` 负责。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
