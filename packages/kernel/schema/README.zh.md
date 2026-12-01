---
description: "声明式 SchemaCore 库（@game-agent/schema）：为插件配置提供校验、默认值填充、序列化、Volatile 支持与 Standard Schema 适配。"
kind: "package-library"
---

# @game-agent/schema

[English](README.md) | 中文

## 概述

`@game-agent/schema` 提供声明式 `Schema`（`SchemaCore`）构建器与校验器，供 **game-agent** 各插件定义 `Config` 约定。它支持对象、基础类型、联合、交叉、元组、字典及递归 `lazy()` 结构校验，同时支持 `.default()`、`.required()`、`.volatile()`、`.role()` 与界面元数据。本包实现了 `@standard-schema/spec`（`~standard`），使 `@game-agent/kernel` 能够自动校验插件配置。编写插件 `Config` 时直接使用本库；它属于纯模块库，不含插件入口。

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

在 Kernel 插件上声明 `static Config` 或 `export const Config` 时使用 `@game-agent/schema`，即可让 `@game-agent/kernel`、`@game-agent/kernel-loader` 与配置界面获得校验、默认值、`simplify()` 简化回写以及 `.volatile()` 热更新能力。

### 入口点

导入默认导出的 `Schema` 构造器（习惯别名为 `z`），并作为函数调用或通过链式构建方法组合。完整构建器与选项见 [`src/index.ts`](src/index.ts)。

```ts
import z from '@game-agent/schema'

export const Config = z.object({
  retries: z.natural().default(3),
  endpoint: z.string().required().volatile(),
})

const parsed = Config({ endpoint: 'https://example.test' })
```

直接调用编译后的 schema 会返回已填充默认值的校验结果，输入不合法时抛出 `Schema.ValidationError`（可通过 `ValidationError.is(err)` 识别）。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 `SchemaCore` 如何构建、校验与简化配置值；使用方式见[使用本包](#use-this-package)。

### 设计概念

`Schema` 在可调用的 schema 函数上挂载了元数据（`SchemaCore.Meta`）、自定义解析器（`Schema.extend()`）、JSON 序列化（`toJSON()`）、用于剥离默认值还原原始配置的 `simplify()`，以及 Standard Schema V1 接口（`vendor: 'schemacore'` 的 `~standard`）。校验时，`Schema.resolve()` 按需克隆输入、依据 `meta.default` 填充缺失字段、通过 `@game-agent/kit` 的 `createVolatile()` 包装 `.volatile()` 节点，并支持 `autofix` 在不抛错的情况下剔除无效属性。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Schema`（`SchemaCore`）、`ValidationError`、内置类型、`simplify()` 与 `~standard` 适配器 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel`](../kernel/README.zh.md) — 在 `resolveConfig()` 中调用 `~standard` 配置校验。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 识别 `vendor === 'schemacore'` 以实现配置比对、`simplify()` 与易变更新。
- [`@game-agent/kit`](../kit/README.zh.md) — 提供 `Schema` 依赖的 `createVolatile`、`clone` 与 `deepEqual`。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/schema` 仅用于校验插件配置对象，不涉及 LLM 提示词或工具调用（面向模型的工具参数 schema 由 `@game-agent/tools` 提供）。

#### KV Cache 影响

无。`@game-agent/schema` 不产生任何模型消息、提示词段落或工具声明。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了本包专注于插件配置 schema 的定位：

- **不用于 LLM 工具 JSON Schema**：模型工具的参数与输出校验由 `@game-agent/tools`（`defineTool`）与 `validateJson` 负责，而非 `@game-agent/schema`。
- **单文件实现**：所有内置解析器均位于 [`src/index.ts`](src/index.ts)；扩展自定义类型需调用 `Schema.extend(type, resolve)`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
