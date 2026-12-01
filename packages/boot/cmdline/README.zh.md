---
description: "通过 ctx.cmdlineArgs 向启动后的内核应用透传启动器剩余命令行参数、退出句柄与就绪信号的引导库。"
kind: "package-library"
---

# @game-agent/cmdline

[English](README.md) | 中文

## 概述

`@game-agent/cmdline` 定义了从启动器到应用插件的命令行交接契约（`ctx.cmdlineArgs`、`ctx.appExit`、`ctx.appReady`）以及配套辅助函数（`provideCmdline`、`parseCmdline`、`exitOnStdinEnd`）。启动器仅解析自身标志（`--profile`、`--patch`、`--dump-config*`），将其余参数原样交给内核应用插件解析。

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

### 适用场景

当编写调用 `provideCmdline` 引导插件树的启动器（如 `apps/cli`、`@game-agent/app-boot`），或编写需要注入 `cmdlineArgs`、`appExit`、`appReady` 并通过 `parseCmdline` 解析应用专属选项的插件时，选用 `@game-agent/cmdline`。本包为纯库包，不提供自挂载插件入口。

### 入口点

提供或消费声明在 [`src/index.ts`](src/index.ts) 中的上下文绑定：

```ts
import { parseCmdline, provideCmdline } from '@game-agent/cmdline'

provideCmdline(ctx, { args: trailingArgv, exit: requestExit, ready: readySignal })
const parsed = parseCmdline(ctx.cmdlineArgs.get(), command)
```

插件通过 `ctx.cmdlineArgs.get()` 读取透传的原始 `argv` 词元，通过 `ctx.appExit(code)` 在插件树释放后请求受控退出，并通过 `ctx.appReady.onReady(...)` 订阅启动完成事件。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

通过把应用参数的解析延迟到 profile 加载之后，树中任意应用插件都能自行定义 `commander` 命令结构或通过惰性 `!!js` 配置表达式读取解析结果，使启动器本身与具体应用参数解耦。`provideCmdline` 在根 `Context` 上挂载 `cmdlineArgs`、`appExit` 与 `appReady`，`exitOnStdinEnd` 则用于在输入流关闭时触发优雅停机。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 导出 `CmdlineArgs`、`AppExit`、`AppReady`、`provideCmdline`、`parseCmdline` 与 `exitOnStdinEnd` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`boot/`](../README.zh.md) — 应用宿主与启动引导组概览。
- [`@game-agent/app-boot`](../app-boot/README.zh.md) — 启动并消费 `cmdlineArgs` 的引导框架库。
- [`@game-agent/cli`](../../../apps/cli/README.zh.md) — 在启动器参数之后透传应用参数的 CLI 入口。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/cmdline` 仅在启动器与内核插件之间传递 CLI 参数和生命周期句柄，不涉及任何提示词或工具定义。

#### KV Cache 影响

本包不参与模型提示词与工具目录构造，对 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

当前契约假定启动器已在插件树读取前安装上下文绑定：

- `Context` 上的 `cmdlineArgs`、`appExit` 与 `appReady` 均为可选属性；在未调用 `provideCmdline` 的直接单元测试中需显式处理 `undefined`。
- `parseCmdline` 要求输入命令定义兼容 Commander 接口约定。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
