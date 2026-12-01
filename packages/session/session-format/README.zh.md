---
description: "纯流式相邻会话格式迁移引擎，提供无损 JSON 边界校验与格式目录构建原语。"
kind: "package-library"
---

# @game-agent/session-format

[English](README.md) | 中文

## 概述

`@game-agent/session-format` 提供不依赖文件系统的纯流式迁移引擎，用于将历史版本会话产物逐步升级到当前版本。它定义了 `defineSessionFormatMigration`、`createSessionFormatChain` 与 `createSessionFormatCatalog`，提供无损 JSON 与安全整数边界校验（`snapshotSessionFormatHeader`、`sessionFormatSafeInteger`）及标准日志命名工具（`sessionFormatLogFilename`），并在遇到损坏或不可迁移数据时抛出强类型错误。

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

当编写分版本格式迁移包（`@game-agent/session-format-v0-to-v1`..`v3-to-v4`）、组装静态目录（`@game-agent/session-format-catalog`）或持久化后端执行历史格式升级恢复时，使用本包。本包为纯工具库，不含 kernel（插件内核）插件表面与磁盘 I/O。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入并构造迁移链或格式目录：

```ts
import { createSessionFormatCatalog, createSessionFormatChain } from '@game-agent/session-format'

const chain = createSessionFormatChain({ targetVersion: 4, migrations: [...] })
const catalog = createSessionFormatCatalog({ currentVersion: 4, codecs: [...], migrations: [...] })
```

`catalog.restore(...)` 按相邻版本步进无损迁移产物，遇到版本断档或结构违规时通过 `SessionFormatError` 或 `SessionFormatUnsupportedMigrationError` 明确拒绝。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

系统不直接维护从任意历史版本到最新版的跨越式转换器，而是要求沿相邻发布版本（`v0→v1→v2→v3→v4`）串联不可变迁移节点，配合 `SessionFormatEventCollector` 流式收集升级事件，使每个历史版本的编解码器一经冻结即可独立长期保持测试稳定。`json.ts` 在境界处深度快照，防止共享可变对象进入持久层。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，重导出迁移链、目录、上下文、文件名、JSON 辅助与类型 |
| [`src/chain.ts`](src/chain.ts) | `defineSessionFormatMigration` 与有序相邻迁移链 `createSessionFormatChain` |
| [`src/catalog.ts`](src/catalog.ts) | `createSessionFormatCatalog` 编解码匹配与迁移调度逻辑 |
| [`src/json.ts`](src/json.ts) | 无损 JSON、安全整数与头文件字段校验辅助函数 |
| [`src/filename.ts`](src/filename.ts) | 规范化 `session[.vN].jsonl` 日志文件名构造与解析 |
| [`src/context.ts`](src/context.ts) | 流式迁移事件输出收集器 `SessionFormatEventCollector` |
| [`src/error.ts`](src/error.ts) | `SessionFormatError` 与 `SessionFormatUnsupportedMigrationError` |
| [`src/types.ts`](src/types.ts) | `SessionFormatHeader`、`SessionFormatEvent`、`SessionFormatCodec` 等类型契约 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与迁移包组概览。
- [`@game-agent/session-format-catalog`](../session-format-catalog/README.zh.md) — 基于本引擎构建的官方全版本迁移目录。
- [`@game-agent/session-format-v0-to-v1`](../session-format-v0-to-v1/README.zh.md) — 首个相邻版本编解码与迁移实现包。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-format` 仅执行离线存储格式结构校验与版本迁移，不涉及模型提示词或工具。

#### KV Cache 影响

本包只处理离线或恢复阶段的存储结构转换，对运行时模型 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

格式升级可靠性依赖连续相邻版本链路与无损 JSON 边界：

- 将旧版产物恢复到目标版本必须存在逐跳相连的迁移器（`from → from+1 → ... → target`），缺环时直接抛出 `SessionFormatUnsupportedMigrationError`。
- 本库仅提供纯内存流式转换逻辑，不承担文件锁、租约或压缩编码（相关物理布局由 `@game-agent/session-persistence-jsonl` 负责）。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
