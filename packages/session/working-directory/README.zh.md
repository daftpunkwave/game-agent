---
description: "会话工作目录服务（ctx.workingDirectory），经由 working-directory/access 瀑布流校验目录访问并向模型呈现 cwd 变更。"
kind: "package-reference"
---

# @game-agent/working-directory

[English](README.md) | 中文

## 概述

`@game-agent/working-directory` 通过 `WorkingDirectoryService`（`ctx.workingDirectory`，`inject = ['fs', 'sessionProjections', 'systemPrompt']`）维护每个会话的当前工作目录根目录。文件与 Shell 工具的相对路径均据此解析；调用 `set()` 或 `ensure()` 时会依次触发 `working-directory/access` 瀑布流校验与 `ctx.fs` 核验，并通过 `systemPrompt` 与会话投影（`./types`）向模型及界面同步目录切换结果。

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

### 何时选择

当会话需要绑定项目工作目录（供 `@game-agent/agent-instructions`、`@game-agent/file-reference-local`、`@game-agent/sandbox-policy` 与 `@game-agent/terminal-bash` 使用）时挂载 `@game-agent/working-directory`。守护进程部署建议显式指定 `defaultDirectory`，防止进程 `cwd` 飘移导致会话根目录分散。

### 最小配置

`@game-agent/working-directory` 在 [`src/index.ts`](src/index.ts) 中接收可选 `defaultDirectory`（必须为绝对路径，默认回退 `process.cwd()`）：

```yaml
- id: working-directory
  name: '@game-agent/working-directory'
  config: {}
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `defaultDirectory` | `process.cwd()` | 未指定独立工作目录的会话所使用的绝对兜底目录路径 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

切换或校验工作目录前会先走 `working-directory/access` 瀑布流事件再持久化到 `ctx.sessionProjections`，使工作树锁定/清理监听器可协调阻塞并在异常时通过 `WorkingDirectoryError`（`error.ts`）原子拒绝而保持原目录不变。目录变化通过 `@game-agent/system-prompt` 呈现给模型，而非伪造用户消息。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkingDirectoryService`（`ctx.workingDirectory`）、`Config`、`working-directory/access` 与 `get`/`ensure`/`set` |
| [`src/error.ts`](src/error.ts) | `WORKING_DIRECTORY_ERROR_CODES`（如 `WORKING_DIRECTORY_INVALID`）与 `WorkingDirectoryError` |
| [`src/types.ts`](src/types.ts) | 无导入负担的 `workingDirectory` 投影类型声明（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化、投影与工作目录包组概览。
- [`@game-agent/fs`](../../fs/fs/README.zh.md) — 负责核验目标目录真实性的 `ctx.fs` 能力 seam。
- [`@game-agent/workspace`](../../workspace/workspace/README.zh.md) — 管理工作区成员关系与默认根路径的注册表。

-----

<a id="model-experience"></a>
## 模型体验

### 活跃工作目录上下文（`systemPrompt`）

#### 模型看到什么

模型在组装后的系统提示词上下文区段中看到当前会话生效的绝对工作目录路径，确保调用文件与 Shell 工具的相对路径参数具有清晰基准。

#### Token 影响

仅在工作目录提示段落增加约 15-25 token 的单行路径文本。

#### KV Cache 影响

单工作区会话期间目录通常固定不变，仅当 `set()` 显式切换工作区目录时才会刷新相关段落。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

目录校验与访问控制遵循严格路径合法性约定：

- 若在 `Config` 中配置相对路径作为 `defaultDirectory`，加载期会直接抛出 `working-directory: defaultDirectory must be absolute`。
- 任意 `working-directory/access` 监听器拒绝时修改都会立即中止，原有记录目录保持不变。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
