---
description: "ctx.sandboxPolicy 服务，负责按次解析沙箱模式、工作区根目录、额外可写目录，并注入缓存友好的系统提示词上下文。"
kind: "package-reference"
---

# @game-agent/sandbox-policy

[English](README.md) | 中文

## 概述

`@game-agent/sandbox-policy` 提供 `ctx.sandboxPolicy` 服务（`SandboxPolicyService`），集中管理部署级沙箱默认配置、按会话 `sandbox/mode` 覆盖、工作区根目录及额外可写目录。在每次模型请求前，它会向 `ctx.systemPrompt` 注入 `sandbox:policy` 上下文段落，在不修改静态系统提示词（system prompt）的前提下告知模型当前文件策略。每次工具调用时，文件系统与 Shell 消费方（consumer）调用 `ctx.sandboxPolicy.resolve({ session, mode })` 获取与可回放 `sandbox/mode` 日志及工作目录一致的 `SandboxExecutionPolicy`。通过代码注册的运行时额外可写目录仅驻留内存，不会跨重启或分叉自动恢复。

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

在挂载了 `sessionProjections` 的环境中挂载 `@game-agent/sandbox-policy`，使受限文件系统、bash、PowerShell 与终端服务共享同一份策略解析结果。

### 何时选用

在使用 `@game-agent/fs-sandbox`、`@game-agent/bash-sandbox`、`@game-agent/pwsh-sandbox` 或 `@game-agent/api-terminal-controller` 的任意运行时组合中选用 `@game-agent/sandbox-policy`。未传配置时默认启用安全的 `'read-only'` 模式，因此需要写入工作区的部署必须显式配置 `mode: 'workspace-write'` 或通过 `setSandboxMode()` 在运行时切换。

### 最小配置

`@game-agent/base` 从启动环境读取 `mode` 与 `workspaceRoot` 挂载 `sandbox-policy`；省略配置字段时回退到 `'read-only'` 与 `process.cwd()`：

```yaml
- id: sandbox-policy
  name: '@game-agent/sandbox-policy'
  config:
    mode: workspace-write
    workspaceRoot: !!js process.cwd()
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `mode` | `'read-only' \| 'workspace-write' \| 'danger-full-access'` | `'read-only'` | 当会话无 `sandbox/mode` 事件且调用未指定覆盖模式时的部署回退模式。 |
| `workspaceRoot` | `string` | `process.cwd()` | 无 NUL 字节的执行世界绝对回退根目录，用于无 agent（智能体）调用或缺少目录的会话。 |
| `additionalWritableRoots` | `string[]` | `[]` | 在 `workspace-write` 下额外允许写入的执行世界绝对目录列表（`read-only` 模式及 Windows 进程沙箱会忽略该列表）。 |

`Config`、`registerWritableRoot()`、`setSandboxMode()` 与 `SANDBOX_MODES` 详见 [`src/index.ts`](src/index.ts) 与 [`src/session-mode.ts`](src/session-mode.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`SandboxPolicyService` 将持久化会话事件 `sandbox/mode`、动态 `workingDirectory` 查询与仅存内存的额外可写目录注册整合进单一的 `resolve()` 接口。

### 设计理念

- **优先级链**：`resolve({ session, mode })` 按 `request.mode`（已批准的单次提权）> `overrideOf(session)`（由 `sandboxMode` 投影折叠的最近一条 `'sandbox/mode'` 事件）> `defaultMode` 顺序裁决。
- **工作区根目录解析**：对于会话调用，`sessionWorkspaceRoot()` 依次读取 `ctx.get('workingDirectory')?.get(session) ?? session.header.cwd ?? this.workspaceRoot`，仅校验路径绝对性与无 NUL 字节（`SandboxInvalidRootError`），不在本层过早规范化远程路径。
- **临时目录授权注册**：`registerWritableRoot(session, directory)` 在 `WeakMap<Session, Map<symbol, string>>` 中记录绑定到 `ctx.effect()` 的条目，使授权按会话严格隔离并在 fiber dispose（资源释放）时自动清理。
- **提示词上下文注入**：当 `ctx.systemPrompt` 存在时，`Service.init` 以 `SANDBOX_POLICY` 顺位注册 `sandbox:policy`，在每次请求前渲染当前模式、工作区根目录及额外可写目录说明。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxPolicyService`、`Config` schema、`sandboxMode` 投影及 `sandbox:policy` 上下文注册 |
| [`src/session-mode.ts`](src/session-mode.ts) | `SessionEventMap['sandbox/mode']` 声明、`SANDBOX_MODES` 与 `setSandboxMode()` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [沙箱分组总览](../README.zh.md) — 对比沙箱 seam、策略服务与平台提供方。
- [`@game-agent/sandbox`](../sandbox/README.zh.md) — 定义 `SandboxExecutionPolicy`、`SandboxMode` 与 `SandboxInvalidRootError`。
- [`@game-agent/sandbox-local`](../sandbox-local/README.zh.md) — 在本地子进程上强制执行已解析策略。
- [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) — 渲染 `sandbox:policy` 动态运行时上下文。

-----

<a id="model-experience"></a>
## 模型体验

### sandbox:policy

#### 模型看到什么

在组成了 `ctx.systemPrompt` 的每次 agent 请求前，模型会在 `SANDBOX_POLICY` 顺位看到一段运行时上下文，声明当前生效的模式（`read-only`、`workspace-write` 或 `danger-full-access`）、经 JSON 转义的会话 `workspaceRoot` 与 `additionalWritableRoots`（附注 Windows 进程沙箱限制），并指示模型按常规尝试可用工具及遵循返回的拒绝或提权指引。

#### Token 影响

每次请求增加一段紧凑的运行时上下文（约 40–90 token，随路径长度与额外可写目录数量浮动），避免在各工具描述中重复策略说明。

#### KV Cache 影响

通过 `systemPrompt.context()` 注入而非改写静态系统提示词前缀，从而在跨会话场景下保持系统提示词与工具声明前缀的 KV Cache 复用，同时将各会话的模式与目录变化局限在运行时上下文段落中。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/session-mode.ts`](src/session-mode.ts) 源码验证的当前限制如下：

- `registerWritableRoot()` 授予的目录仅保留在内存中并绑定到调用方 `Context` fiber，不会写入会话日志；会话恢复或分叉（fork）后必须重新注册。
- 在 Windows（`win32`）上，`additionalWritableRoots` 仅对进程内文件工具生效；受限子进程会忽略这些额外目录。
- 传入相对路径或含 NUL 字节的 `workspaceRoot` / `additionalWritableRoots` 会在插件加载时抛错；相对或含 NUL 字节的会话 `cwd` 会在 `resolve()` 时抛出 `SandboxInvalidRootError`（`SANDBOX_INVALID_ROOT`）。
- `setSandboxMode()` 会在追加 `sandbox/mode` 事件前校验 `SANDBOX_MODES`，因此无效值不会改变会话日志。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
