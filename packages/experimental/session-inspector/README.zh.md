---
description: "Session Inspector 插件的 Host 占位实现：空的 apply() 只为让客户端发现该插件；浏览器端检查器尚未进入本仓库。"
kind: "package-reference"
---

# @game-agent/experimental-session-inspector

[English](README.md) | 中文

## 概述

`@game-agent/experimental-session-inspector` 是 Session Inspector 插件的 Host 半部；按其包元数据的描述，该插件提供一个浏览器端检查器，用于查看会话的原始日志与分组后的聊天消息。本包在 Host 上不做任何事：`apply()` 为空，不注册任何服务、工具或监听器。它唯一的用途是让客户端发现该插件。浏览器端检查器尚未进入本仓库，因此目前挂载本包不会产生任何可见效果。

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

在 profile 补丁中挂载该行即可；它不注入任何服务，也不接受任何配置。

### 适用场景

仅当某个客户端随附 Session Inspector 的浏览器半部并查找本 Host 包时才挂载本包。本仓库目前没有这样的客户端；没有它时，该行不起作用。

### 最小配置

```yaml
- id: session-inspector
  name: '@game-agent/experimental-session-inspector'
```

[`src/index.ts`](src/index.ts) 只导出 `apply()`；没有 `Config`、`name` 或 `inject`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明包如何实现上述能力；可观测的外部约定见[使用本包](#use-this-package)。

### 设计概念

`apply()` 为空，意味着加载本包只会创建一个没有任何副作用的插件。[`package.json`](package.json) 导出入口、`./locale/*.json`、`./src/*` 与 `./package.json`；不声明 `gameAgent` 字段，也没有 `./client` 导出。`locale/*.json` 文件以八种语言提供插件的 `meta.title` 与 `meta.description`。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 空的 `apply()` Host 入口 |
| [`package.json`](package.json) | 包导出；`@game-agent/kernel` 是唯一的开发依赖 |
| [`locale/en.json`](locale/en.json) | 英文插件标题与描述；其他语言的文件位于同一目录 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/experimental/`](../README.zh.md) — 实验性包的分组概览。
- [`@game-agent/session`](../../core/session/README.zh.md) — 会话日志与事件，即该检查器按描述所展示的对象。

-----

<a id="model-experience"></a>
## 模型体验

无，因为 `apply()` 不在 Host 上注册任何内容。

#### KV Cache 影响

无；本包不添加任何工具、提示词段落或会话事件。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

本包的当前状态：

- 浏览器端检查器（`src/client/**`、`./client` 导出及其 `*.client.*` 测试）尚未进入本仓库；在此之前，本包没有任何用户可见效果。
- 本包没有测试。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
