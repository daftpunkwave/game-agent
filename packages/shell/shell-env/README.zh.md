---
description: "管理可信按次执行 GAME_AGENT_* 环境变量的 ctx.shellEnv ShellEnvRegistry 插件，含保留内置变量与贡献者注册。"
kind: "package-reference"
---

# @game-agent/shell-env

[English](README.md) | 中文

## 概述

`@game-agent/shell-env` 提供 `ctx.shellEnv`（`ShellEnvRegistry`），这是一个独立于具体工具的受管 `GAME_AGENT_*` 环境变量注册表，在每次模型 Shell 调用前重建。调用 `collect(execution)` 时，它会生成内置环境事实（`GAME_AGENT_HOME`、`GAME_AGENT_SHELL='1'`、可选 `GAME_AGENT_NODE_EXECUTABLE`、`GAME_AGENT_SESSION_ID` 及来自 `ctx.profileContext` 的 profile 路径）并合并已排序的插件贡献。已注册贡献者须提前声明所有权键名，并在插件 fiber 卸载时自动注销；底层执行器会清除宿主残留的 `GAME_AGENT_*` 变量后最后合并此快照。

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

在运行 `@game-agent/tool-bash` 或 `@game-agent/tool-pwsh` 的组合中挂载 `@game-agent/shell-env`，或注入 `shellEnv` 以注册插件自有的 `GAME_AGENT_*` 变量。

### 何时选用

只要启用了面向模型的 Shell 工具就应挂载 `@game-agent/shell-env`（`@game-agent/base` 默认包含）；`tool-bash` 与 `tool-pwsh` 的 `inject` 均强依赖 `ctx.shellEnv`。

### 最小配置

`Config` 接受一个可选字段用于覆盖 `GAME_AGENT_HOME`：

```yaml
- id: shell-env
  name: '@game-agent/shell-env'
  config:
    gameAgentHome: !!js process.env.GAME_AGENT_HOME
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `gameAgentHome` | `string` | `resolveGameAgentHome()`（`$GAME_AGENT_HOME` 或 `~/.game-agent`） | 每次收集快照时暴露为 `GAME_AGENT_HOME` 的目录路径。 |

`ShellEnvRegistry`、`BashEnvContributor` 与 `SHELL_ENV_CONTRIBUTION_INVALID` 见 [`src/index.ts`](src/index.ts) 与 [`src/error.ts`](src/error.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

- **保留内置变量**：`collect(execution)` 填充 `GAME_AGENT_HOME`、`GAME_AGENT_SHELL='1'`、`GAME_AGENT_NODE_EXECUTABLE`（非 `node:sea` 单文件可执行程序时）、`GAME_AGENT_SESSION_ID`（来自 `execution.agent.session.header.id`）以及 `GAME_AGENT_PROFILE` / `GAME_AGENT_PROFILE_DIR` / `GAME_AGENT_INSTALL_DIR`（当挂载 `ctx.profileContext` 时）。
- **声明式所有权与按 fiber 清理**：`register(contributor)` 校验贡献者名称唯一性、`GAME_AGENT_[A-Z][A-Z0-9_]*` 键名格式、非空描述，以及不与 `RESERVED_BASH_ENV_KEYS` 或已有归属者冲突，并通过 `ctx.effect` 自动注销。
- **确定性快照校验**：`collect()` 按贡献者名称排序依次执行解析，若返回未声明键或非字符串值则抛出 `ShellEnvError`（`SHELL_ENV_CONTRIBUTION_INVALID`），并冻结排序后的结果对象。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ShellEnvRegistry`、`Config`、`apply()`、内置变量收集以及 `register()`/`list()` |
| [`src/error.ts`](src/error.ts) | `SHELL_ENV_ERROR_CODES`（`SHELL_ENV_CONTRIBUTION_INVALID`）与 `ShellEnvError` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [Shell 分组概览](../README.zh.md) — 展示 `shell-env` 与 `ctx.shell` 执行器及工具的配合关系。
- [`@game-agent/tool-bash`](../tool-bash/README.zh.md) 与 [`@game-agent/tool-pwsh`](../tool-pwsh/README.zh.md) — 在每次命令执行时消费 `ctx.shellEnv.collect(exec)`。
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.zh.md) — 定义 `GAME_AGENT_ENV_PREFIX` 并在合并 `gameAgentEnv` 前清除宿主残留环境变量。
- [`@game-agent/home-paths`](../../util/home-paths/src/index.ts) — 解析默认 `$GAME_AGENT_HOME` 路径。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响：通过 `@game-agent/tool-bash` 与 `@game-agent/tool-pwsh`，工具描述会告知模型可通过受管 `$GAME_AGENT_*`（或 `$env:GAME_AGENT_*`）环境变量读取当前运行时事实。

#### KV Cache 影响

自身无直接影响；`ctx.shellEnv` 仅在执行时注入子进程环境变量，不修改提示词前缀。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

以下当前边界已在 [`src/index.ts`](src/index.ts) 中核实：

- `list()` 仅枚举插件注册的贡献者变量，不包含注册表自有的 7 个内置 `GAME_AGENT_*` 变量（`GAME_AGENT_HOME`、`GAME_AGENT_SHELL`、`GAME_AGENT_SESSION_ID`、`GAME_AGENT_PROFILE`、`GAME_AGENT_PROFILE_DIR`、`GAME_AGENT_INSTALL_DIR`、`GAME_AGENT_NODE_EXECUTABLE`）。
- 持久化 PTY 工具（`@game-agent/tool-bash-persistent`、`@game-agent/tool-pwsh-persistent`）复用长生命周期 `ctx.terminals` 会话，不会在每次命令时重新注入 `ctx.shellEnv`。
- 在 `node:sea` 单文件可执行程序中运行时，`collect()` 会省略 `GAME_AGENT_NODE_EXECUTABLE`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
