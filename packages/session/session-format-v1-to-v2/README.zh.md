---
description: "冻结的已发布 v1/v2 会话编解码器与将助手流块压缩为 v2 格式的迁移实现。"
kind: "package-library"
---

# @game-agent/session-format-v1-to-v2

[English](README.md) | 中文

## 概述

`@game-agent/session-format-v1-to-v2` 冻结了会话格式 `v2` 编解码器（`releasedV2SessionFormatCodec`）、字段处置表 `RELEASED_V2_EVENT_DISPOSITIONS` 与相邻迁移器 `sessionFormatV1ToV2`。它依托 `@game-agent/session-format`、`@game-agent/session-format-v0-to-v1` 与 `@game-agent/llm`（`AssistantStreamAccumulator`）将早期细粒度流分片压缩为紧凑的 `AssistantStreamRecord`，并执行严格的 `v2` 结构校验。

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

在 `@game-agent/session-format-catalog`、`@game-agent/session-format-v2-to-v3` 或涉及历史 `v1`/`v2` 日志恢复的验证套件中使用本包。本包为纯库包，不含内核插件挂载入口。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入 `sessionFormatV1ToV2`、`releasedV2SessionFormatCodec` 或 `restoreReleasedV2Artifact`：

```ts
import { releasedV2SessionFormatCodec, sessionFormatV1ToV2 } from '@game-agent/session-format-v1-to-v2'
```

遇到异常事件结构或损坏的流分片序列时，统一抛出 `SessionFormatError` 或 `SessionFormatUnsupportedMigrationError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`v2` 格式借助 `@game-agent/llm` 的 `AssistantStreamAccumulator` 将历史逐字流事件无损合并成可完整回放的 `AssistantStreamRecord` 压缩记录。`validation.ts` 执行严格头校验与键集核查（`assertReleasedV2Header`），同时 `src/testing/validation.ts` 借助 `BlockAssembler` 与 `expandAssistantStream` 验证物理/逻辑等价性。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，汇总 `v1`/`v2` 编解码器、处置表与迁移器 |
| [`src/codec.ts`](src/codec.ts) | 冻结的 `releasedV2SessionFormatCodec` 实现 |
| [`src/migration.ts`](src/migration.ts) | 将 `v1` 助手流分片压缩为 `v2` 记录的 `sessionFormatV1ToV2` |
| [`src/dispositions.ts`](src/dispositions.ts) | `RELEASED_V2_EVENT_DISPOSITIONS` 字段映射规则 |
| [`src/validation.ts`](src/validation.ts) | `assertReleasedV2Header`、键集校验与 `restoreReleasedV2Artifact` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与格式迁移包组概览。
- [`@game-agent/session-format-v0-to-v1`](../session-format-v0-to-v1/README.zh.md) — 提供 `v1` 输入的上游迁移包。
- [`@game-agent/session-format-v2-to-v3`](../session-format-v2-to-v3/README.zh.md) — 接续升级至 `v3` 的下游迁移包。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-format-v1-to-v2` 仅在离线或冷恢复时转换历史持久化记录，不增加任何模型提示词或工具。

#### KV Cache 影响

格式压缩迁移仅作用于历史存盘读取阶段，对线上对话 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

相邻版本流压缩严格受限于上游链式前置与流完整性：

- 仅处理 `v1` → `v2` 转换，`v0` 日志须先经 `@game-agent/session-format-v0-to-v1` 升级。
- 要求历史助手流序列能够通过 `@game-agent/llm` 的 `AssistantStreamAccumulator` 无损重装。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
