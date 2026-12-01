---
description: "抽象 ctx.shell ShellExecutor Service Definition、执行与进程句柄约定以及共享退出状态标记解析器。"
kind: "package-reference"
---

# @game-agent/shell

[English](README.md) | 中文

## 概述

`@game-agent/shell` 定义了抽象的 `ShellExecutor` 内核服务（`ctx.shell`），将 Shell 消费方与具体操作系统执行器解耦。它规定了两段式请求解析（`resolve(request)` 生成 `ShellExecSpec`，随后 `execute(spec)` 返回 `ShellExecution`）、增量 `readOutput()` 与非消费型 `observed` 流读取器、先因优先的 `timedOut` / `aborted` 语义，以及用于拆分 `[exit code: N]` 和 `[killed by signal: X]` 标记的 `parseExitStatus()`。运行时需挂载具体提供方（`@game-agent/bash-local`、`@game-agent/bash-sandbox`、`@game-agent/pwsh-local` 或 `@game-agent/pwsh-sandbox`）。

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

在实现 `ShellExecutor` 提供方、从工具或钩子调用 `ctx.shell` 或在 UI/宿主代码中解析渲染后的退出标记时依赖 `@game-agent/shell`。

### 何时选用

在 Shell 执行器（`bash-*`、`pwsh-*`）、工具（`tool-bash`、`tool-pwsh`）以及导入 `parseExitStatus()` 的回放/UI 代码之间建立共享 seam 时使用 `@game-agent/shell`。运行时 profile 应挂载具体执行器包，而非单独挂载此抽象基类。

### 最小配置

`@game-agent/shell` 导出抽象 `Service` 子类（`super(ctx, 'shell')`），自身不带插件 `Config`。具体执行器继承 `ShellExecutor` 并实现 `resolve()` 与 `execute()`：

```ts
import type { Context } from '@game-agent/kernel'
import ShellExecutor, { type ShellExecRequest, type ShellExecSpec, type ShellExecution } from '@game-agent/shell'

export abstract class CustomShellExecutor extends ShellExecutor {
  constructor(ctx: Context) {
    super(ctx)
  }

  abstract resolve(request: ShellExecRequest): ShellExecSpec
  abstract execute(spec: ShellExecSpec): Promise<ShellExecution>
}
```

`ShellRunResult`、`ShellProcess`、`ShellSandboxInfo` 与 `parseExitStatus()` 见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts) 与 [`src/render.ts`](src/render.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **两阶段 `resolve` → `execute`**：调用方先将部分填充的 `ShellExecRequest`（`workdir`、`timeoutMs`、`onExpiry`、`stdoutMaxBytes`、`stdin`、`env`、`gameAgentEnv`、`sandboxPolicy`）传入 `resolve()`，填充默认配置并裁剪上限生成 `ShellExecSpec`，再交由 `execute()` 启动进程。
- **前后台双视图句柄**：`execute()` 返回同时包含 `ShellProcess`（`status`、`done`、增量 `readOutput()`、非消费型 `observed` 读取器、`kill()`、`sandbox`）与记忆化前台投影 `result()` 的 `ShellExecution`。`done` 永不 reject（启动失败结算为 `killed` 并把错误写入 stderr）；仅基础设施故障时 `result()` 会 reject。
- **共享退出标记解析**：[`src/render.ts`](src/render.ts) 从已渲染的工具输出末尾提取 `\n[killed by signal: ...]` 或 `\n[exit code: N]`，使终端卡片在回放时能够分离输出正文与退出状态徽章。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ShellExecutor` 抽象服务、`Context.shell` 类型扩展与 `sandboxMode` 访问器 |
| [`src/types.ts`](src/types.ts) | `ShellExecRequest`、`ShellExecSpec`、`ShellExecution`、`ShellProcess`、`ShellRunResult` 与 `ShellSandboxInfo` |
| [`src/render.ts`](src/render.ts) | `tool-bash`/`tool-pwsh` 与回放 UI 共享的 `parseExitStatus()` 与 `ParsedExitStatus` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 对比 `shell/` 分组中的全部执行器与工具。
- [`@game-agent/bash-local`](../bash-local/README.zh.md) 与 [`@game-agent/bash-sandbox`](../bash-sandbox/README.zh.md) — 实现 `ShellExecutor` 的 POSIX bash 提供方。
- [`@game-agent/pwsh-local`](../pwsh-local/README.zh.md) 与 [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.zh.md) — 实现 `ShellExecutor` 的 PowerShell 提供方。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 此处重导出的底层 `CollectedOutput` 与 `SubprocessOutputReader` 类型来源。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash` 与 `@game-agent/tool-pwsh`，`ShellRunResult`、`ShellSandboxInfo` 与 `parseExitStatus()` 共同决定渲染到工具输出中的退出码、信号、超时与沙箱拒绝事实。

#### KV Cache 影响

自身无直接影响；`@game-agent/shell` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 中核实：

- 仅提供抽象 `ShellExecutor` 类；运行时必须挂载诸如 `@game-agent/bash-sandbox` 或 `@game-agent/pwsh-sandbox` 的具体提供方才能获得 `ctx.shell`。
- `sandboxMode` 默认为 `undefined`，且 `ShellExecutor` 自身不持有会话任务 id、轮询或完成通知（这些能力归属 `@game-agent/jobs`）。
- `parseExitStatus()` 仅匹配字符串末尾的 `\n[killed by signal: ...]` 或 `\n[exit code: N]` 行，两者皆无时默认视为正常退出 `0`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
