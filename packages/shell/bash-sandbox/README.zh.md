---
description: "通过 ctx.sandbox 与 ctx.sandboxPolicy 隔离 bash -c 并区分策略拒绝与运行器故障的 SandboxBashExecutor 提供方。"
kind: "package-reference"
---

# @game-agent/bash-sandbox

[English](README.md) | 中文

## 概述

`@game-agent/bash-sandbox` 继承 `@game-agent/bash-local` 实现 `ctx.shell`（`SandboxBashExecutor`），依据 `ctx.sandboxPolicy` 解析的按调用策略通过 `ctx.sandbox` 隔离 `bash -c` 命令。在 `read-only` 与 `workspace-write` 模式下，它调用 `ctx.sandbox.confine()` 包装 `['bash', '-c', command]`，保留每个进程的运行器特征直至结算，并将沙箱拒绝（`sandbox.denied`）与运行器故障（前台抛出 `SandboxUnavailableError`、后台标记 `runnerFailed`）明确区分。`danger-full-access` 下命令无包装直接执行。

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

在挂载 `@game-agent/sandbox` 与 `@game-agent/sandbox-policy` 时，用 `@game-agent/bash-sandbox` 替换 `@game-agent/bash-local`。

### 何时选用

在 Linux 与 macOS profile 中只要需要操作系统级沙箱隔离 `bash` 命令（`@game-agent/base` 在非 `win32` 平台默认如此），就应选用 `@game-agent/bash-sandbox`。Windows（`win32`）平台请改用 `@game-agent/pwsh-sandbox`。

### 最小配置

`SandboxBashExecutor` 原样继承 `@game-agent/bash-local` 的 `Config`；沙箱默认策略由 `ctx.sandboxPolicy` 管理：

```yaml
- id: bash-sandbox
  name: '@game-agent/bash-sandbox'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

全部六个 `Volatile` 配置字段见 [`@game-agent/bash-local`](../bash-local/README.zh.md)，`SandboxBashExecutor` 实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **按调用隔离与策略回退**：`resolve()` 写入 `request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()`。当 `mode !== 'danger-full-access'` 时，`execute()` 向 `executeArgv()` 传入异步准备回调，在命令自身超时预算内调用 `ctx.sandbox.confine(['bash', '-c', spec.command], policy, signal)`。
- **按进程归属诊断特征**：`processFacts` 按进程实例保存 `denialSignatures`、`runnerFailureRules`、`enforcement` 与 `runnerProgram` 直至进程结算，避免并发调用间诊断规则相互串扰。
- **运行器故障优先判定**：结算时，[`src/helpers.ts`](src/helpers.ts) 先检查 `classifyRunnerFailure()` 与 `isRunnerSpawnFailure()` 再匹配 `matchesSignature()`，确保损坏的沙箱运行器在前台抛出 `SandboxUnavailableError` 或在后台标记 `runnerFailed: true`，而不会误判为普通策略拒绝。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxBashExecutor`（`inject = ['subprocess', 'sandbox', 'sandboxPolicy']`）与 `onProcessDone()` |
| [`src/helpers.ts`](src/helpers.ts) | `classifyDenial()`、`classifyRunnerFailure()`、`isRunnerSpawnFailure()` 与 `matchesSignature()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `bash-sandbox` 与 `bash-local`、`pwsh-sandbox`。
- [`@game-agent/bash-local`](../bash-local/README.zh.md) — 提供 `Config`、`ENV_OVERRIDES` 与 `executeArgv()` 的基类。
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.zh.md) — `ctx.sandbox` 的 `confine()` 约定与故障分类器。
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.zh.md) — 解析 `SandboxExecutionPolicy` 与 `defaultMode`。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash`，暴露 `sandboxMode` 会触发工具声明 `sandbox_permissions` 与 `justification` 参数，而 `result.sandbox` 驱动 `[sandbox: ...]` 拒绝标记与运行器故障提示。

#### KV Cache 影响

自身无直接影响；`@game-agent/bash-sandbox` 不注册系统提示词，不过暴露 `sandboxMode` 会使 `tool-bash` 静态包含提权参数。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 中核实：

- 必须同时挂载 `ctx.sandbox` 与 `ctx.sandboxPolicy`；若操作系统运行器缺失或损坏，会快速失败并抛出 `SandboxUnavailableError`（`SANDBOX_UNAVAILABLE`）或标记 `runnerFailed: true`，绝不回退为无沙箱执行。
- 仅支持 POSIX `bash -c` 调用；Windows profile 会禁用 `bash-sandbox` 并改用 `@game-agent/pwsh-sandbox`。
- 仅隔离单次非交互命令；持久化 PTY 会话由 `@game-agent/terminal-bash` 独立处理。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
