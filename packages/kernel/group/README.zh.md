---
description: "加载器分组插件（@game-agent/kernel-group）：在父级加载器组下挂载嵌套的插件条目列表。"
kind: "package-reference"
---

# @game-agent/kernel-group

[English](README.md) | 中文

## 概述

`@game-agent/kernel-group` 从 `@game-agent/kernel-loader` 导出 `Group` 插件，使声明式配置树能够在同一节点下编组一组相关插件条目。分组条目在其 `config` 数组中容纳子级 `EntryOptions`，统一协调它们的创建、更新与销毁，并可作为整体被禁用或隔离。当需要在单个配置树内以内联方式编组插件、而非拆分到独立文件时，选用本包。本包依赖 `@game-agent/kernel-loader`，且不在 `ctx` 上注册独立服务属性。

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

在加载器配置条目中引用 `@game-agent/kernel-group` 并设置 `group: true`（或直接挂载 `Group`），即可托管嵌套插件列表。

### 适用场景

当需要在同一配置树中内联组织多个插件，使其共享启用/禁用开关或隔离边界时，选用 `@game-agent/kernel-group`。若嵌套条目存放在外部 YAML 或 JSON 文件中，请改用 [`@game-agent/kernel-include`](../include/README.zh.md)。

### 最小配置

在 Kernel YAML 中声明一个分组条目，并在 `config` 下填写子条目：

```yaml
- id: tools-group
  name: '@game-agent/kernel-group'
  group: true
  config:
    - id: timer
      name: '@game-agent/kernel-timer'
```

实现入口见 [`src/index.ts`](src/index.ts) 及 [`EntryGroup` / `Group`](../loader/src/config/group.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `Group` 如何委托 `EntryGroup` 管理子条目；配置用法见[使用本包](#use-this-package)。

### 设计概念

`src/index.ts` 将 `@game-agent/kernel-loader` 的 `Group` 作为默认插件导出。`Group` 继承自 `EntryGroup`，通过 `static readonly [EntryGroup.key] = true` 标记自身以免 `Loader` 提前对子配置求值表达式，设置 `ctx.fiber.entry.subgroup`，监听 `internal/update` 按 `id` 协调子条目的增删改，并在 fiber 释放时调用 `stop()` 移除全部子条目。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 将 `@game-agent/kernel-loader` 的 `Group` 作为默认导出重导出 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 定义 `Group`、`EntryGroup`、`EntryTree` 与 `EntryOptions`。
- [`@game-agent/kernel-include`](../include/README.zh.md) — 基于外部文件的嵌套配置树替代方案。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-group` 仅负责组织加载器配置条目，不产生任何模型提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/kernel-group` 不引入任何提示词文本或工具定义。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 `Group` 对 `@game-agent/kernel-loader` 的轻量委托设计：

- **依赖 `@game-agent/kernel-loader` 条目上下文**：`Group` 构造函数会读取 `ctx.fiber.entry!.parent.tree`，无法在脱离加载器托管的 `Entry` fiber 之外独立实例化。
- **不支持外部文件持久化**：子条目内联保存在父条目的 `config` 数组中；需要文件级持久化的分组请使用 `@game-agent/kernel-include`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
