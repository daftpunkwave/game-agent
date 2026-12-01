---
description: "可组合人格设定插件（persona）：向 ctx.systemPrompt 注册作用域隔离的系统提示词前后缀覆盖、完整提示词模式与运行时上下文抑制开关。"
kind: "package-reference"
---

# @game-agent/persona

[English](README.md) | 中文

## 概述

`@game-agent/persona` 是一个 Kernel 函数插件（`name = 'persona'`），通过注入 `ctx.systemPrompt` 注册作用域隔离的 `deployment:persona-prefix` 与 `deployment:persona-suffix` 系统提示词段落。它支持严格的 `{{...}}` 变量插值、抑制其余所有段落的 `complete` 模式，以及屏蔽动态运行时上下文快照的 `includeRuntimeContext` 开关。当预设组合或 profile 覆盖层需要为不同 Agent 配置各自的人格设定而无需重复配置 `system-prompt` 时，选用本包。插件 fiber 释放时会自动还原继承的部署或父级人格定义。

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

在 Agent 作用域或预设的 `plugins` 列表中挂载 `@game-agent/persona`，即可覆盖部署级人格前缀、后缀或运行时上下文策略。

### 何时选用

当某个 Agent 预设或作用域需要独立的系统提示词人格设定，而非沿用 [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) 上的全局 `personaPrefix` 与 `personaSuffix` 时，选用 `@game-agent/persona`。省略或留空 `suffix` 会遮蔽继承的部署后缀使其不再生效。

### 最小配置

在 Kernel YAML 中配置必填的 `prefix` 及可选覆盖项：

```yaml
- id: persona
  name: '@game-agent/persona'
  config:
    prefix: 'You are a focused specialist working in {{cwd}}.'
    suffix: ''
    complete: false
    includeRuntimeContext: true
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `prefix` | `string` | 必填 | 渲染为 `deployment:persona-prefix` 的模板；为空时渲染阶段省略该段落 |
| `suffix` | `string` | `''` | 渲染为 `deployment:persona-suffix` 的模板；为空时会遮蔽继承的后缀 |
| `complete` | `boolean` | `false` | 设为 `true` 时，将 `prefix` 作为完整系统提示词并抑制后缀及所有其他段落 |
| `includeRuntimeContext` | `boolean` | `true` | 设为 `false` 时，调用 `ctx.systemPrompt.suppressRuntimeContext()` 抑制当前作用域的动态运行时快照 |

`Config` 与 `apply()` 实现见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明作用域段落注册及销毁还原机制；配置说明见 [使用本包](#use-this-package)。

### 设计概念

`apply(ctx, config)` 向 `ctx.systemPrompt` 注册两个段落：按 `DEPLOYMENT_PERSONA_PREFIX` 顺序注册 `PERSONA_PREFIX_SECTION`（`deployment:persona-prefix`）并传入 `complete: config.complete ?? false`，按 `DEPLOYMENT_PERSONA_SUFFIX` 顺序注册 `PERSONA_SUFFIX_SECTION`（`deployment:persona-suffix`）并传入 `text: config.suffix ?? ''`。若 `includeRuntimeContext` 为 `false`，还会调用 `ctx.systemPrompt.suppressRuntimeContext()`。由于所有注册均绑定在 `ctx` 上，fiber 释放时仅移除本插件的覆盖项，从而重新显现继承或同作用域先前的定义。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config` schema、`apply()` 及重导出的 `PERSONA_PREFIX_SECTION` / `PERSONA_SUFFIX_SECTION` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/system-prompt`](../../core/system-prompt/README.zh.md) — 必需的 `ctx.systemPrompt` 注册表，负责段落组装、变量插值与运行时上下文生成。
- [`@game-agent/agent-preset`](../agent-preset/README.zh.md) — 常在内嵌 `plugins` 中包含 `@game-agent/persona` 的声明式预设行。
- [`@game-agent/agent-preset-registry`](../agent-preset-registry/README.zh.md) — 在隔离作用域内挂载预设使人格设定生效。

-----

<a id="model-experience"></a>
## 模型体验

### `persona` 系统提示词段落

#### 模型看到什么

模型看到经变量插值后的 `prefix` 作为 `deployment:persona-prefix`、以及 `suffix` 作为 `deployment:persona-suffix` 包裹核心与工具指引；启用 `complete: true` 时系统提示词仅包含 `prefix`；设置 `includeRuntimeContext: false` 时省略动态运行时上下文快照。

#### Token 影响

消耗取决于渲染后的 `prefix` 与 `suffix` 文本长度；启用 `complete: true` 或 `includeRuntimeContext: false` 屏蔽其余段落和动态快照时可显著减少提示词 token 开销。

#### KV Cache 影响

只要插值的 `{{...}}` 变量保持稳定且该插件在会话期间持续挂载，就能在多轮间复用 KV Cache；在会话中途挂载或卸载 `persona` 会改变系统提示词前缀并使缓存失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`@game-agent/persona` 当前存在以下已验证的限制：

- 严格模板插值：`prefix` 与 `suffix` 中的 `{{...}}` 占位符对已注册 `ctx.systemPrompt` 变量执行严格求值，引用未注册变量会导致提示词组装失败。
- `complete: true` 会屏蔽所有同级段落：开启 `complete` 会同时抑制 `deployment:persona-suffix` 及注册在 `ctx.systemPrompt` 中的所有工具、技能和指导段落。
- 依赖 `ctx.systemPrompt`：`@game-agent/persona` 声明注入 `['systemPrompt']`，缺少 `@game-agent/system-prompt` 时无法激活。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
