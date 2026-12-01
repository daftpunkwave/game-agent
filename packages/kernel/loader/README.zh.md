---
description: "插件加载器服务（@game-agent/kernel-loader）：管理声明式配置条目树、模块解析、表达式插值、易变配置热更新与服务隔离。"
kind: "package-reference"
---

# @game-agent/kernel-loader

[English](README.md) | 中文

## 概述

`@game-agent/kernel-loader` 为 `@game-agent/kernel` 提供 `ctx.loader`（`Loader`）声明式配置与插件加载运行时。它维护由 `Entry` 与 `EntryGroup` 构成的条目树（`EntryTree`），基于 `baseUrl` 解析并导入插件模块，在条目所属上下文内求值 `!!js` 表达式，在不卸载 fiber 的情况下就地提交易变配置（`.volatile()`）更新，并落实 `isolate` 与 `intercept` 边界。当应用通过 YAML/JSON 配置树启动或需要热更新配置时，选用本包。`Loader` 自身不直接写入磁盘文件，文件持久化由 `@game-agent/kernel-include` 或自定义子类实现 `commit()` 完成。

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

在根 `@game-agent/kernel` `Context` 上挂载或继承 `Loader`，即可安装 `ctx.loader` 并加载声明式插件树。

### 适用场景

当插件需要以配置条目（`EntryOptions`）形式声明，并具备动态重载、作用域服务隔离或 `!!js` 配置求值能力（而非写死 `ctx.plugin(...)` 调用）时，选用 `@game-agent/kernel-loader`。如需 YAML/JSON 文件持久化，请搭配 [`@game-agent/kernel-include`](../include/README.zh.md) 使用。

### 最小配置

在 Kernel YAML 中挂载 `Loader`，可按需指定解析相对路径的 `baseUrl`：

```yaml
- id: loader
  name: '@game-agent/kernel-loader'
  config:
    baseUrl: 'file:///path/to/profile/'
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `baseUrl` | `string` | `undefined` | 写入 `ctx.baseUrl` 用于解析相对插件与配置路径的基础 URL |

`Loader.Config`、`Loader.Intercept`（`await?: boolean`）及 `loader/*` 事件见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明条目树、表达式求值、服务隔离与易变配置更新的实现机制；使用方式见[使用本包](#use-this-package)。

### 设计概念

`Loader` 继承 `EntryTree` 并将自身注册到 `ctx.loader`。每个 `Entry` 负责校验 `EntryOptions`（`id`、`name`、`config`、`group`、`disabled`、`inject`、`isolate`、`intercept`），通过 `createResolve(baseUrl)` 与 `import()` 加载模块，并挂接 `internal/config`、`internal/commit`、`internal/update` 与 `internal/plugin` 钩子。当 `equalExceptVolatile` 判定仅有 `.volatile()` 路径发生变化时，`Entry` 直接原地更新 `Volatile` 引用并派发 `loader/volatile-update` 而不重启 fiber；否则先执行 `loader/patch-context` 再重新挂载或更新 fiber。服务隔离（`isolate`）通过 `LocalRealm` 与 `GlobalRealm` 划分隔离域，使同级插件组可以在不污染父上下文的前提下隔离服务。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Loader` 服务（`ctx.loader`）、`Config`、`Intercept` 与 `loader/*` 事件 |
| [`src/config/tree.ts`](src/config/tree.ts) | `EntryTree` 抽象树、`EntryChange` 与 `ModuleNotFoundError` |
| [`src/config/entry.ts`](src/config/entry.ts) | `Entry`、`EntryOptions`、fiber 更新及 `volatileEntries()` 就地提交 |
| [`src/config/group.ts`](src/config/group.ts) | 管理嵌套条目列表的 `EntryGroup` 与 `Group` 插件 |
| [`src/config/isolate.ts`](src/config/isolate.ts) | 实现服务隔离的 `LocalRealm` 与 `GlobalRealm` 插件 |
| [`src/config/diff.ts`](src/config/diff.ts) | 识别易变字段差异的 `equalExceptVolatile()` |
| [`src/config/utils.ts`](src/config/utils.ts) | `evaluate()`、`interpolate()`、`isJsExpr()`、`EntryValidationError` 与 `SourceLocation` |
| [`src/internal.ts`](src/internal.ts) | 封装 Node.js `--expose-internals` 模块缓存的 `ModuleLoader` |
| [`src/resolve.ts`](src/resolve.ts) | 按作用域解析 ESM 模块的 `createResolve()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel`](../kernel/README.zh.md) — 底层 `Context`、`Fiber` 与 `internal/*` 生命周期钩子。
- [`@game-agent/kernel-include`](../include/README.zh.md) — 支持 YAML `$include`、补丁与 `!!js` 的文件型 `EntryTree`。
- [`@game-agent/kernel-hmr`](../hmr/README.zh.md) — 借助 `ctx.loader.internal`（`ModuleLoader`）执行开发态插件热替换。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-loader` 仅依据配置树加载和重载微内核插件 fiber，不产生任何模型提示词、消息或工具。

#### KV Cache 影响

无直接影响。`Loader` 本身不持有提示词或模型调用（但卸载/重载贡献提示词的插件 fiber 会间接改变后续提示词组装结果）。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 Node.js 加载器内部接口与配置树持久化分工：

- **HMR 模块缓存访问依赖 `--expose-internals`**：若 Node.js 未开启 `--expose-internals`，`ModuleLoader.fromInternal()` 返回 `undefined`，导致 `@game-agent/kernel-hmr` 无法执行局部热替换。
- **`EntryTree.commit` 需由子类或 `@game-agent/kernel-include` 实现**：基础 `Loader` 仅在内存中跟踪条目变更；将变更写回 YAML/JSON 文件需使用 `Include` 或自定义 `commit(change)`。
- **`!!js` 表达式通过 `Function` 求值**：`evaluate()` 在条目上下文作用域（`with (ctx)`）内执行 `JsExpr`，因此被加载的配置树必须视为可信代码。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
