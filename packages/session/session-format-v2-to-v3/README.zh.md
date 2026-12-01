---
description: "已发布的 V2 编解码器与流式系统提示词提升、规范信封及 PTC 向 V3 会话格式的迁移库。"
kind: "package-library"
---

# @game-agent/session-format-v2-to-v3

[English](README.md) | 中文

## 概述

`@game-agent/session-format-v2-to-v3` 提供冻结的 `V3` 会话编解码器（`releasedV3SessionFormatCodec`）、严格的 `V2` 准入与 `V3` 规范载荷校验器（`assertV3RowAdmission`、`assertV3StructuralRow`）以及相邻迁移器 `sessionFormatV2ToV3`。它将早期系统提示词变更提升至流式模型、重写规范 V3 事件信封、迁移 PTC 调用记录并重映射本地事件坐标（`remapEvent`）。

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

在 `@game-agent/session-format-catalog`、`@game-agent/session-format-v3-to-v4` 或针对历史 `V2`/`V3` 产物的迁移校验测试中使用本包。本包为纯工具库，不含内核插件注册逻辑。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入 `releasedV3SessionFormatCodec`、`sessionFormatV2ToV3` 或 `restoreReleasedV3Artifact`：

```ts
import { releasedV3SessionFormatCodec, sessionFormatV2ToV3 } from '@game-agent/session-format-v2-to-v3'
```

面对违规行结构或非法 V3 信封，会稳定抛出 `SessionFormatError` 或 `SessionFormatUnsupportedMigrationError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`payload.ts` 在完全独立于活跃 `V4` 会话包的前提下完成 `V2` 历史准入检查，防止未来 schema 改动影响既有日志文件。`migration.ts` 通过摘要对比将系统提示词升级为结构化更新、转换 `SURFACE_TYPES` 表面事件及 PTC 记录（`canonicalizeTransformedEvent`），并利用 `references.ts` 在扩展行后重写局部事件索引偏移。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，重导出 V2/V3 编解码、迁移函数与校验工具 |
| [`src/codec.ts`](src/codec.ts) | `releasedV3SessionFormatCodec` 与 `assertV3RowAdmission` |
| [`src/migration.ts`](src/migration.ts) | 将 `V2` 提升为规范信封与 PTC 结构的 `sessionFormatV2ToV3` |
| [`src/payload.ts`](src/payload.ts) | 独立的 `V2` 准入审查与 `V3` 载荷规范化校验 |
| [`src/references.ts`](src/references.ts) | 行扩展后的本地坐标重映射器（`remapEvent`） |
| [`src/validation.ts`](src/validation.ts) | `assertReleasedV3Header` 与 `restoreReleasedV3Artifact` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与迁移包组概览。
- [`@game-agent/session-format-v1-to-v2`](../session-format-v1-to-v2/README.zh.md) — 提供 `V2` 输入的上游迁移包。
- [`@game-agent/session-format-v3-to-v4`](../session-format-v3-to-v4/README.zh.md) — 接续升级至当前 `V4` 格式的最终相邻迁移步骤。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-format-v2-to-v3` 只在离线存储加载阶段升级历史信封与事件坐标，不向模型提供任何提示词或工具。

#### KV Cache 影响

格式迁移只发生在冷数据读取期间，对线上模型推理的 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

`V2` → `V3` 规范化强制保持历史独立性与严格校验：

- 更早代次的日志（`v0`、`v1`）须先沿前置迁移链升至 `v2`，方可由 `sessionFormatV2ToV3` 处理。
- 对损坏或不可无损重构的历史信封直接抛出 `SessionFormatError` 拒绝，不做猜测性修补。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
