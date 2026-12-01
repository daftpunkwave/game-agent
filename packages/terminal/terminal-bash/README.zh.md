---
description: "基于 ctx.subprocess.spawnTerminal、@xterm/headless 与 ctx.sandboxPolicy 注册在 ctx.terminals 上的本地 bash 与 pwsh PTY 后端插件。"
kind: "package-reference"
---

# @game-agent/terminal-bash

[English](README.md) | 中文

## 概述

`@game-agent/terminal-bash` 在 `ctx.terminals` 上注册 `BashTerminalBackend`（默认类型 `'shell'`），用于托管持久化 `bash` 或 `pwsh` 交互式 PTY 会话。它通过 `ctx.subprocess.spawnTerminal()` 启动终端，当 `ctx.sandboxPolicy` 解析为 `read-only` 或 `workspace-write` 时通过 `ctx.sandbox` 隔离启动参数，注入 OSC `133;D;` 提示符就绪标记，使用 `@xterm/headless` 与清洗器过滤终端控制序列，并在存在活跃 PTY 时阻止会话中途切换 `sandbox/mode`。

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

将 `@game-agent/terminal-bash` 与 `terminals`、`sandboxPolicy`、`subprocess` 和 `workingDirectory` 一并挂载，为持久化 Shell 会话提供后端支撑。

### 何时选用

当 `@game-agent/tool-bash-persistent`、`@game-agent/tool-pwsh-persistent` 或终端 API 控制器需要本地 `bash` 或 `pwsh` PTY 后端时挂载 `@game-agent/terminal-bash`。Windows 或 PowerShell profile 请设置 `shellDialect: 'pwsh'`；省略 `shellDialect` 则默认使用 `/bin/bash`。

### 最小配置

`Config` 默认 `backendType: 'shell'` 与 `shellDialect: 'bash'`；托管持久化 PowerShell 时设置 `shellDialect: 'pwsh'`：

```yaml
- id: terminal-bash
  name: '@game-agent/terminal-bash'
  config:
    backendType: shell
    shellDialect: bash
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | 注册到 `ctx.terminals` 的后端类型键。 |
| `shellDialect` | `'bash' \| 'pwsh'` | `'bash'` | 决定默认 `shellPath`、`shellArgs` 与启动引导逻辑的 Shell 方言。 |
| `shellPath` | `string` | `'/bin/bash'` 或 `resolvePwshPath()` | 覆盖方言默认值的显式交互式 Shell 可执行文件路径。 |
| `shellArgs` | `string[]` | `['--noprofile', '--norc', '-i']` 或 `['-NoLogo', '-NoProfile']` | 覆盖方言默认值的显式 Shell 启动参数。 |
| `rows` / `cols` | `number` | `40` / `160` | 初始 PTY 视口行列数。 |
| `scrollbackLines` / `scrollbackMaxBytes` | `number` | `10000` / `4194304`（4 MiB） | 保留逻辑回滚行数与 UTF-8 字节上限。 |
| `maxReadBytes` | `number` | `262144`（256 KiB） | 单次 `read()` 或结算视口最多返回的字节数（不得超过 `scrollbackMaxBytes`）。 |
| `pollIntervalMs` / `exactProbeAfterMs` | `number` | `50` / `150` | 就绪轮询间隔与触发操作系统精确前台探测前的延迟。 |
| `idleSilenceMs` / `handoffGraceMs` / `promptTailGraceMs` | `number` | `3000` / `500` / `0` | 判定 `inferred_idle` 前的静默阈值与提示符标记宽限窗口。 |
| `timeoutMs` / `disposeGraceMs` | `number` | `30000` / `3000` | 单次发送或 `pwsh` 启动的绝对超时，以及 `TERM`→`KILL` 销毁宽限期。 |

全部 16 个 `Config` 字段与校验不变量见 [`src/config.ts`](src/config.ts) 与 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **方言启动与沙箱包装**：`spawnArgv()` 解析 `ctx.sandboxPolicy.resolve({ session })`；非 `danger-full-access` 模式强依赖 `ctx.sandbox`（缺失抛出 `NO_SANDBOX`），并对 `[shellPath, ...shellArgs]` 执行沙箱包装。`bash` 通过 `PS1` 与 `PROMPT_COMMAND` 发射 OSC `133;D;$?` 标记，而 `pwsh` 交互式写入 `ENCODING_PREAMBLE + PWSH_PROMPT_SETUP` 直至出现 `stdin_read` 就绪状态。
- **沙箱模式变更围栏**：`ensureSandboxModeFence()` 监听 `internal/dispatch` 上的 `session/event`（`sandbox/mode`），只要 `ctx.terminals.hasOwnerActivity(owner)` 为真即拒绝修改模式，避免运行中的受限 PTY 在策略变化后继续按旧权限执行。
- **无头终端仿真与清洗**：[`src/session.ts`](src/session.ts) 将 PTY 输出送入懒加载的 `@xterm/headless`（自动回复 CPR/DA 等终端协议查询），经 [`src/sanitize.ts`](src/sanitize.ts) 清除 ANSI/OSC 控制序列，结合 `CONTROLLED_PROMPT` 与 `inspectForeground()` / `inspectActivity()` 判定状态，并用 `BoundedTextBuffer` 保留有界回滚输出。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `BashTerminalBackend`、`apply()`、`PWSH_PROMPT_SETUP` 与 `ensureSandboxModeFence()` |
| [`src/config.ts`](src/config.ts) | `Config` 模式、`ShellDialect`、`resolveConfig()` 与 `validateConfig()` |
| [`src/session.ts`](src/session.ts) | `LocalPtySession`、懒加载 `@xterm/headless` 应答、`BoundedTextBuffer` 与就绪探测 |
| [`src/sanitize.ts`](src/sanitize.ts) | `PROMPT_MARKER_PREFIX`、`CONTROLLED_PROMPT` 与 `TerminalSanitizer` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [终端分组概览](../README.zh.md) — 介绍 `terminal-bash` 与 `ctx.terminals` 的配合。
- [`@game-agent/terminal`](../terminal/README.zh.md) — `TerminalSessionService` 与 `TerminalErrorCode`（`NO_SANDBOX`、`STARTUP_TIMEOUT`、`STARTUP_EXITED`）。
- [`@game-agent/subprocess-local`](../../subprocess/subprocess-local/README.zh.md) — 使用懒加载 `node-pty` 实现 `spawnTerminal()`。
- [`@game-agent/tool-bash-persistent`](../../shell/tool-bash-persistent/README.zh.md) 与 [`@game-agent/tool-pwsh-persistent`](../../shell/tool-pwsh-persistent/README.zh.md) — 消费该后端的模型工具。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash-persistent` 与 `@game-agent/tool-pwsh-persistent`，由 `TerminalSanitizer` 剥离原始 ANSI 控制序列、`@xterm/headless` 响应终端能力探测，并按 `scrollbackLines`、`scrollbackMaxBytes` 与 `maxReadBytes` 限制回滚输出体积。

#### KV Cache 影响

自身无直接影响；`@game-agent/terminal-bash` 不注册系统提示词或工具模式。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 与 [`src/config.ts`](src/config.ts) 中核实：

- 只要会话归属者仍有活跃或创建中的 PTY 会话，`ensureSandboxModeFence()` 即拒绝变更该会话的 `sandbox/mode`，调用方必须先关闭终端再切换沙箱模式。
- 在受限模式（`read-only`、`workspace-write`）下缺少 `ctx.sandbox` 会直接抛出 `TerminalError`（`NO_SANDBOX`），且运行时要求 `node-pty` 与 `@xterm/headless` 均可正常加载。
- `TerminalSanitizer` 面向行式文本消费进行输出规范化，不支持全屏交互式 TUI 帧缓冲。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
