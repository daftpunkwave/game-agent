---
description: 为交互式 shell 终端、屏幕读取、保留策略与附着提供 Typert RPC 控制。
kind: package-reference
---

# Terminal Controller

[English](README.md) | 中文

## 概述

`@game-agent/api-terminal-controller` 依赖 `subprocess`、`sandboxPolicy`、`workingDirectory` 与 `typert` 注册 `TerminalController`（`ctx.terminalController`），强制执行 `maxTerminals` 限制并解析平台 shell。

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

挂载 `TerminalController` 并按需配置候选 shell 与容量上限，即可向 UI 或 SDK 客户端暴露终端会话 RPC。

```ts
import * as terminalController from '@game-agent/api-terminal-controller'

app.plugin(terminalController, {
  maxTerminals: 8,
  shellCandidates: ['zsh', 'bash', 'fish', 'pwsh', 'powershell', 'cmd'],
})
```

### 关键导出与服务

- `TerminalController`（`ctx.terminalController`，命名空间 `'terminal'`）：暴露 `environment`、`shells`、`list`、`create`、`openForAgent`、`readScreen`、`inspectActivity`、`retain`、`attach`、`rename` 与 `close`。
- `Config`：配置 `{ shell?: { path, name, args }, shellCandidates?: string[], maxTerminals?: number }`（默认 `maxTerminals = 8`）。
- `./types`：共享终端描述符、屏幕快照、活动状态与尺寸调整契约。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>源码结构</summary>

shell 发现、终端屏幕缓冲、保留定时器、智能体作用域打开与流桥接拆分在 [src/](src/) 下的模块化文件中。

- [src/index.ts](src/index.ts)：插件配置、配置模式与 `TerminalController` 服务注册。
- [src/terminal.ts](src/terminal.ts)：终端生命周期管理与容量限制强制执行。
- [src/shells.ts](src/shells.ts)：宿主 shell 发现与候选解析。
- [src/screen.ts](src/screen.ts)：屏幕缓冲捕获与检查辅助逻辑。
- [src/retention.ts](src/retention.ts)：空闲保留与清理调度。
- [src/stream.ts](src/stream.ts)：已附着客户端的输出流连接。
- [src/agent.ts](src/agent.ts)：智能体所属终端的打开逻辑（`openForAgent`）。
- [src/types.ts](src/types.ts)：终端控制器 RPC 类型。

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [API 包组](../README.zh.md) — 控制器与网关包总览。
- [执行与沙箱子系统](../../../docs/subsystems/execution-and-sandbox.zh.md) — 沙箱与 shell 集成详情。

-----

<a id="model-experience"></a>
## 模型体验

#### 模型看到什么

当智能体工具通过 `openForAgent` 打开或检查终端时，模型看到的是经清理的命令输出与退出活动，而非原始 PTY 控制序列。

#### KV Cache 影响

本控制器在提示词上下文之外管理进程状态，不会向 KV cache 添加固定 token。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 每个运行时实例的活跃终端数量受 `maxTerminals`（默认 `8`）限制。
- 交互式 shell 可用性取决于宿主操作系统中是否存在 `shellCandidates` 列出的可执行程序。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

有关沙箱与 Typert 集成详情，参见 [docs/subsystems/execution-and-sandbox.zh.md](../../../docs/subsystems/execution-and-sandbox.zh.md) 与 [packages/api/README.zh.md](../README.zh.md)。

</details>
