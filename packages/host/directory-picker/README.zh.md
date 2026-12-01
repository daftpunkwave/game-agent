---
description: "抽象工作区目录选择能力 seam（ctx.directoryPicker），分离本地原生弹窗与远程目录浏览后端。"
kind: "package-reference"
---

# @game-agent/host-directory-picker

[English](README.md) | 中文

## 概述

`@game-agent/host-directory-picker` 定义抽象 `ctx.directoryPicker` 内核服务（`DirectoryPicker`），将 Web 图形界面的工作区目录选择操作与具体宿主实现解耦。后端通过 `DirectoryPickerCapabilities` 声明 `native`（系统弹窗）或 `browse`（远程目录列举，类型位于 `./types` 的 `DirectoryEntry` / `DirectoryListing`）能力，消费方则统一处理 `DirectoryPickerErrorCode` 失败返回。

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

当控制器（如 `@game-agent/api-workspace-controller`）或宿主平台后端需要让运维人员选择或浏览候选工作区目录时，依赖 `@game-agent/host-directory-picker`，而非直接耦合具体的系统文件对话框实现。

### 最小配置

`@game-agent/host-directory-picker` 导出抽象 `DirectoryPicker` 服务类（`ctx.directoryPicker`）与 `./types` 类型入口，本身不定义插件 `Config` 字段（`config: {}`）：

```ts
import DirectoryPicker from '@game-agent/host-directory-picker'

export default class CustomDirectoryPicker extends DirectoryPicker {
  // Implement native/browse directory selection capabilities
}
```

能力声明与 `DirectoryPickerError` 见 [`src/index.ts`](src/index.ts)，浏览器安全的 `DirectoryEntry` / `DirectoryListing` 定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

桌面原生目录弹窗（`native`）与无头远程目录浏览（`browse`）在交互模型上截然不同，`DirectoryPicker` 显式暴露 `DirectoryPickerCapabilities` 标志而非强行抽象为单一低配接口；同时 `./types` 保持纯类型无运行时依赖，使浏览器客户端与宿主共享完全一致的列举结构。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 抽象 `DirectoryPicker` 服务、`ctx.directoryPicker` 扩展与能力/错误定义 |
| [`src/types.ts`](src/types.ts) | 客户端安全的 `DirectoryEntry` 与 `DirectoryListing` 类型（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`host/`](../README.zh.md) — 宿主服务包组概览。
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.zh.md) — 消费 `ctx.directoryPicker` 暴露工作区选择接口的远程控制器。
- [`@game-agent/workspace`](../../workspace/workspace/README.zh.md) — 当前活跃工作区解析服务。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/host-directory-picker` 仅服务于人类运维界面选定工作区，不向模型添加系统提示词或工具。

#### KV Cache 影响

本包完全位于界面工作区选择路径，对模型 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

作为抽象能力 seam，具体目录选取逻辑依赖外部提供方：

- 包内未内置默认提供方实现；若运行环境未挂载具体实现，`ctx.directoryPicker` 不可用。
- 调用方需根据 `capabilities` 区分处理本地弹窗选择与远程目录列表浏览。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
