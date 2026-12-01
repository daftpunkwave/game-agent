---
description: "控制台日志导出插件（@game-agent/kernel-logger-console）：为 @game-agent/kernel 日志系统提供支持色彩、时间戳、耗时差与标签对齐的控制台格式化输出。"
kind: "package-reference"
---

# @game-agent/kernel-logger-console

[English](README.md) | 中文

## 概述

`@game-agent/kernel-logger-console` 导出 `ConsoleExporter` 插件，通过 `ctx.logger.exporter()` 将自身注册为 `@game-agent/kernel` 的控制台日志输出器。它通过条件导出分别适配 Node.js（基于 `supports-color` 与 `util.inspect` 的 `%o`/`%O` 格式化器）与浏览器环境（`default` 入口），支持自定义时间戳格式（`showTime`）、消息间隔耗时（`showDiff`）、颜色深度（`colors`）以及日志名称对齐样式（`label`）。当需要将内核日志以可读形式输出到终端或浏览器控制台时，选用本包。它直接调用 `console.log` 输出，不提供文件轮转存储。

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

在根 `Context` 或 Kernel YAML 配置中挂载 `@game-agent/kernel-logger-console`，即可将 `ConsoleExporter` 接入 `ctx.logger`。

### 适用场景

当需要把 `ctx.logger(name)` 产生的日志以人类可读格式输出到终端或浏览器控制台时，选用 `@game-agent/kernel-logger-console`。若需将结构化日志接入 OpenTelemetry 管线，请选用 OTel 导出器而非 `ConsoleExporter`。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/kernel-logger-console`，可按需调整格式化选项：

```yaml
- id: logger-console
  name: '@game-agent/kernel-logger-console'
  config:
    showTime: 'yyyy-MM-dd hh:mm:ss '
    showDiff: false
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `colors` | `false \| 0 \| 1 \| 2 \| 3` | 自动（Node 下取 `supportsColor.stdout.level`，浏览器下为 `false`） | ANSI 终端色彩支持级别（`ColorSupportLevel`） |
| `maxLength` | `number` | `undefined` | 格式化消息的可选最大截断长度 |
| `levels` | `Record<string, number>` | `undefined` | 按日志器名称覆盖日志级别阈值 |
| `showDiff` | `boolean` | `false` | 在消息末尾追加距上一条日志的时间差 `+duration` |
| `showTime` | `string` | `'yyyy-MM-dd hh:mm:ss '` | 传递给 `Time.template()` 的时间戳格式前缀 |
| `label` | `LabelStyle` | `undefined` | 日志名称标签对齐样式 `{ width?, margin?, align?: 'left' \| 'right' }` |

`ConsoleExporter` 与 `ConsoleExporter.Config` 见 [`src/shared.ts`](src/shared.ts) 与 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 Node 与浏览器条件导出拆分及日志渲染逻辑；配置用法见[使用本包](#use-this-package)。

### 设计概念

`package.json` 将 `.` 导出的 `node` 条件映射至 `src/index.ts`、将 `default` 条件映射至 `src/browser.ts`，二者均继承 `src/shared.ts` 中的基础 `ConsoleExporter`。构造函数合并 `getDefaults()` 与外部 `config` 后立即调用 `ctx.logger.exporter(this)`。`render(message)` 通过 `Time.template()` 生成可选时间前缀，使用 `Logger.code()` 为日志器名称分配稳定色号，对齐名称标签与 `[I]`/`[W]`/`[E]` 级别徽章，为多行内容补齐缩进，并按需在末尾拼接 `Time.format(diff)`。Node 子类额外探测 `supportsColor.stdout` 并注册基于 `util.inspect` 的 `%o` 与 `%O` 格式化器。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | Node.js 入口，补充 `supports-color` 默认值与 `util.inspect` `%o`/`%O` 格式化器 |
| [`src/browser.ts`](src/browser.ts) | 无 Node 内置模块依赖的浏览器入口 |
| [`src/shared.ts`](src/shared.ts) | `ConsoleExporter` 基类、`Config` schema、`LabelStyle` 与 `render()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel`](../kernel/README.zh.md) — 提供 `LoggerService`、`Logger`、`Message` 与 `Exporter` 基座。
- [`@game-agent/kit`](../kit/README.zh.md) — 提供 `ConsoleExporter.render()` 使用的 `Time.template()` 与 `Time.format()`。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-logger-console` 仅将内核诊断日志格式化后输出到控制台，不涉及 LLM 上下文或工具。

#### KV Cache 影响

无。`@game-agent/kernel-logger-console` 不产生任何面向模型的提示词或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了本包纯粹的控制台输出定位：

- **仅输出至控制台**：`export()` 直接调用 `console.log(this.render(message))`，不支持写入磁盘日志文件、日志轮转或输出结构化 JSON 流。
- **浏览器入口不含 `util.inspect`**：[`src/browser.ts`](src/browser.ts) 条件导出省略了 Node 的 `util.inspect` `%o`/`%O` 格式化器与 `supports-color` 检测。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
