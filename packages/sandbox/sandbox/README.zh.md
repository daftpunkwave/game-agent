---
description: "抽象 ctx.sandbox Service Definition、SandboxMode 策略类型、可写根目录推导、提权审批辅助函数与运行器失败分类器。"
kind: "package-reference"
---

# @game-agent/sandbox

[English](README.md) | 中文

## 概述

`@game-agent/sandbox` 定义 `SandboxProvider` 服务（`ctx.sandbox`）以及按次传入文件作用策略（`read-only` 或 `workspace-write`）运行子进程的共享沙箱词汇表。除抽象 `confine(argv, policy)` 契约外，本包还拥有统一的可写根目录推导（`writableRoots`、`workspaceWritableRoots`）、快速失败的用户审批提权流程（`approveEscalation`）、面向模型的拒绝标记（`sandboxDenialMarker`、`escalationHintMarker`）以及运行器标准错误分类器（`classifyRunnerFailure`、`isRunnerSpawnFailure`、`matchesSignature`）。部署时需挂载 `@game-agent/sandbox-local` 等具体提供方以注入 `ctx.sandbox`。本包仅约束宿主机文件效应，不负责网络或容器级隔离。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

在实现 `SandboxProvider` 后端、从子进程或 Shell 执行器消费 `ctx.sandbox`，或在工具族中统一可写目录校验与提权报错时依赖 `@game-agent/sandbox`。

### 何时选用

将 `@game-agent/sandbox` 用作策略解析（`@game-agent/sandbox-policy`）、工具提权（`@game-agent/tool-bash`、`@game-agent/tool-fs`）与操作系统隔离提供方（`@game-agent/sandbox-local`）之间的共享契约边界。实际 profile 部署应挂载 `@game-agent/sandbox-local` 与 `@game-agent/sandbox-policy`，而不是单独挂载本抽象 seam。

### 最小配置

`@game-agent/sandbox` 导出抽象 `Service` 子类（`super(ctx, 'sandbox')`），无插件 `Config`。具体提供方继承 `SandboxProvider` 并实现 `confine()`：

```ts
import type { Context } from '@game-agent/kernel'
import SandboxProvider, { type ConfinedArgv, type SandboxPolicy } from '@game-agent/sandbox'

export class CustomSandboxProvider extends SandboxProvider {
  constructor(ctx: Context) {
    super(ctx)
  }

  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: ['my-runner', '--', ...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}
```

完整错误码（`SANDBOX_UNAVAILABLE`、`SANDBOX_PREPARATION_ERROR_CODES`、`SANDBOX_ESCALATION_ERROR_CODES`）及辅助函数契约详见 [`src/index.ts`](src/index.ts)、[`src/escalation.ts`](src/escalation.ts)、[`src/roots.ts`](src/roots.ts) 与 [`src/diagnostics.ts`](src/diagnostics.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本包集中维护所有沙箱提供方与工具族必须遵守的不变量，确保拒绝语义、提权提示词（prompt）与可写路径规则不会各自漂移。

### 设计理念

- **按次隔离 seam**：`SandboxProvider.confine(argv, policy, signal)` 接收已解析的 `SandboxPolicy`（`mode: 'read-only' | 'workspace-write'`、`workspaceRoot`、可选 `additionalWritableRoots`、可选 `sessionId`），返回包含 `enforcement`（`'full' | 'partial'`）、后端特有 `denialSignatures` 及结构化 `runnerFailureRules` 的 `ConfinedArgv`。
- **规范可写目录推导**：[`src/roots.ts`](src/roots.ts) 计算 `workspaceWritableRoots()`（规范化 `workspaceRoot` 加上非符号链接的物理 `additionalWritableRoots`）和 `writableRoots()`（追加规范 `/tmp` 与 `os.tmpdir()`），使 `@game-agent/fs-sandbox` 与进程沙箱在 `workspace-write` 边界上保持一致。
- **提权审批编排**：[`src/escalation.ts`](src/escalation.ts) 校验 `sandbox_permissions` 与 `justification` 成对参数，通过 `WIDER_MODES` 强制严格放宽检查，经结构化 `EscalationApprover` 向用户请求单次审批，并生成跨工具族一致的 `sandboxDenialMarker` / `escalationHintMarker`。
- **失败归因区分**：[`src/diagnostics.ts`](src/diagnostics.ts) 将可执行文件启动失败（`isRunnerSpawnFailure`）与运行器自身致命错误（`classifyRunnerFailure`）同真实子进程被拒（`matchesSignature`）明确区分开来。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxProvider` 服务类、策略类型、`SandboxUnavailableError` 与 `SandboxPreparationError` |
| [`src/escalation.ts`](src/escalation.ts) | `approveEscalation()`、`validateEscalationArgs()`、拒绝/提示标记与 `SandboxEscalationError` |
| [`src/roots.ts`](src/roots.ts) | `canonicalPath()`、`workspaceWritableRoots()`、`writableRoots()` 与 `SandboxInvalidRootError` |
| [`src/diagnostics.ts`](src/diagnostics.ts) | `isRunnerSpawnFailure()`、`classifyRunnerFailure()` 与 `matchesSignature()` |
| [`src/locales.ts`](src/locales.ts) | 面向多语言的 `escalationDisplayReason()` 审批提示文本 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [沙箱分组总览](../README.zh.md) — 对比 `sandbox/` 分组下所有包。
- [`@game-agent/sandbox-local`](../sandbox-local/README.zh.md) — 面向 Linux、macOS 与 Windows 的具体 `SandboxProvider` 实现。
- [`@game-agent/sandbox-policy`](../sandbox-policy/README.zh.md) — 按会话解析 `SandboxExecutionPolicy` 并注入模型策略上下文。
- [`@game-agent/fs-sandbox`](../../fs/fs-sandbox/README.zh.md) — 复用 `writableRoots()` 实现进程内文件系统围栏。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/tool-bash`、`@game-agent/tool-pwsh` 与 `@game-agent/tool-fs` 作用：本包提供 `sandboxPermissionsDescription`、`sandboxDenialMarker`、`escalationHintMarker` 与 `ESCALATION_TARGETS`，由各工具 schema 及错误响应呈现给模型。

#### KV Cache 影响

无直接影响；本包自身不向模型请求添加提示词分段或工具声明。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/roots.ts`](src/roots.ts) 源码验证的当前限制如下：

- 本包仅提供抽象 `SandboxProvider` 类；运行时必须配合 `@game-agent/sandbox-local` 等具体提供方才能实施进程隔离。
- `SandboxMode` 仅约束宿主机文件效应（`read-only`、`workspace-write`、`danger-full-access`）；网络隔离与进程隔离不在约定范围内。
- `additionalWritableRoots` 必须是已存在的物理非符号链接目录（缺失或符号链接目录会抛出 `SandboxInvalidRootError`），且 Windows 进程沙箱会忽略额外可写目录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
