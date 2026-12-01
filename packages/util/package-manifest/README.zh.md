---
description: "无运行时导出的纯 TypeScript 类型声明，覆盖 package.json 的 gameAgent 元数据、插件本地化展示、组合包、profile 与浏览器客户端模块清单。"
kind: "package-library"
---

# @game-agent/package-manifest

[English](README.md) | 中文

## 概述

`@game-agent/package-manifest` 提供零运行时导出的纯 TypeScript 类型声明，涵盖 **game-agent** `package.json` 元数据（`GameAgentPackageManifest`、`GameAgentManifest`、`GameAgentBundleManifest`、`GameAgentProfileManifest`、`GameAgentClientManifest`）、本地化插件展示字段（`LocalizedText`、`PluginLocalizedMeta`）以及浏览器客户端模块产物（`GameAgentClientModuleManifest`、`ClientModuleMeta`、`ClientBundleRequire`）。运行时的 JSON 校验与默认值解析归属各读取包自行负责。需要共享元数据清单形状而不引入运行时依赖时选用本包。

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

当需要为 `package.json` 中的 `gameAgent` 字段、`LocalizedText` 插件元数据或编译后浏览器客户端模块工厂声明类型时（由 `@game-agent/app-boot` 与 `@game-agent/util-text-search` 消费），通过 `import type` 引用 `@game-agent/package-manifest`。本包为纯类型库，不包含运行时代码或 kernel（插件内核）插件接口。

### 入口点

从 `@game-agent/package-manifest` 仅以类型方式导入元数据清单接口与客户端模块工厂契约。全部导出声明见 [`src/index.ts`](src/index.ts)、[`src/types.ts`](src/types.ts) 与 [`src/client-module.ts`](src/client-module.ts)。

```ts
import type { GameAgentPackageManifest, LocalizedText } from '@game-agent/package-manifest'

const title: LocalizedText = { en: 'World', zh: '世界' }
const manifest: GameAgentPackageManifest = {
  name: '@game-agent/example',
  version: '0.0.0',
  gameAgent: { manifestVersion: 1, bundle: { patch: './game-agent.patch.yml' } },
}
```

由于本包仅导出类型，尝试从 `@game-agent/package-manifest` 进行运行时值导入不会得到任何运行时对象。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明元数据清单与客户端模块声明的划分方式；公共约定见[使用本包](#use-this-package)。

### 设计概念

[`src/index.ts`](src/index.ts) 从两个职责单一的声明文件中通过 `export type` 重新导出类型：[`src/types.ts`](src/types.ts) 定义 `package.json` 作者字段（`GameAgentPackageManifest`、`GameAgentEnginesManifest`、`GameAgentBundleManifest`、`GameAgentProfileManifest`、`GameAgentClientManifest`、`LocalizedText`、`PluginLocalizedMeta`），而 [`src/client-module.ts`](src/client-module.ts) 定义编译后的浏览器模块入口与延迟样式表描述符（`GameAgentClientModuleManifest`、`ClientModuleFactory`、`ClientBundleRequire`、`ClientModuleMeta`）。具体校验逻辑与默认值由各消费加载器或构建器分别实现。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 仅含类型的公共入口，重导出包元数据清单与客户端模块声明 |
| [`src/types.ts`](src/types.ts) | `package.json` `gameAgent` 元数据、`engines` 与 `LocalizedText` / `PluginLocalizedMeta` 类型 |
| [`src/client-module.ts`](src/client-module.ts) | `GameAgentClientModuleManifest`、`ClientModuleFactory`、`ClientBundleRequire` 与样式表元数据类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/util-text-search`](../text-search/README.zh.md) — 通过 `localizedValues` 消费 `LocalizedText` 的检索库。
- [`@game-agent/app-boot`](../../boot/app-boot/README.zh.md) — 消费 `GameAgentPackageManifest` 的 profile 与组合包加载器。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/package-manifest` 仅包含编译期 TypeScript 类型声明，无运行时执行、提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/package-manifest` 不产生任何运行时产物、提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于刻意保持纯粹的类型声明契约：

- **无运行时导出或 schema 校验器**：`package.json` 解析、校验、图标大小与 `realpath` 检查以及默认值回退须由各读取包自行实现。
- **仅限编译期导入**：消费方必须使用 `import type`（值导入会失败或被擦除为空模块）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
