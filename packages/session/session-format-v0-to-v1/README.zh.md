---
description: "冻结的已发布 v0 会话编解码器、严格 v0/v1 载荷校验以及向共享布局 v1 的确定性身份迁移。"
kind: "package-library"
---

# @game-agent/session-format-v0-to-v1

[English](README.md) | 中文

## 概述

`@game-agent/session-format-v0-to-v1` 冻结了历史会话格式 `v0` 与 `v1` 的编解码器（`releasedV0SessionFormatCodec`、`releasedV1SessionFormatCodec`）、事件处理处置表（`RELEASED_V0_EVENT_DISPOSITIONS`）以及向共享结构 `v1` 升级的相邻迁移器 `sessionFormatV0ToV1`。上层通过 `@game-agent/session-format-catalog` 调用本包来无损恢复并严格校验历史日志。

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

当构建格式目录（`@game-agent/session-format-catalog`）、串联后续相邻升级步骤（`@game-agent/session-format-v1-to-v2`）或运行历史恢复测试时，使用 `@game-agent/session-format-v0-to-v1`。本包为纯库包，不包含插件挂载接口。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入 `sessionFormatV0ToV1`、`releasedV0SessionFormatCodec`、`releasedV1SessionFormatCodec` 或 `restoreReleasedV1Artifact`：

```ts
import { releasedV0SessionFormatCodec, releasedV1SessionFormatCodec, sessionFormatV0ToV1 } from '@game-agent/session-format-v0-to-v1'
```

遇到异常坐标、已废弃载荷格式或断链关系时，通过 `@game-agent/session-format` 抛出 `SessionFormatError` 或 `SessionFormatUnsupportedMigrationError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

将早期版本编解码规则冻结在独立版本包中，可以保证核心会话模块日后演进时绝不会无意破坏老旧日志的解析兼容性。`dispositions.ts` 为每一种已发布 `v0` 事件规定精确字段处置方式，同时 `payload-validation.ts`、`relationships.ts` 与 `validation.ts` 在流式写入 `v1` 前逐项核查结构与事件引用关系。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，汇总编解码、处置表、校验器与 `v0→v1` 迁移 |
| [`src/codec.ts`](src/codec.ts) | 冻结的 `releasedV0SessionFormatCodec` 与 `releasedV1SessionFormatCodec` |
| [`src/migration.ts`](src/migration.ts) | 将产物转换为共享布局 `v1` 的 `sessionFormatV0ToV1` |
| [`src/dispositions.ts`](src/dispositions.ts) | `RELEASED_V0_EVENT_DISPOSITIONS` 处置定义与事件清单 |
| [`src/payload-validation.ts`](src/payload-validation.ts) 与 [`src/relationships.ts`](src/relationships.ts) | 严格的 `v0`/`v1` 事件负载与图关系断言 |
| [`src/validation.ts`](src/validation.ts) | 头文件、坐标与表面元数据校验器（`restoreReleasedV1Artifact`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话格式、持久化与投影包组概览。
- [`@game-agent/session-format`](../session-format/README.zh.md) — 驱动本包运行的相邻格式迁移引擎。
- [`@game-agent/session-format-v1-to-v2`](../session-format-v1-to-v2/README.zh.md) — 下一个相邻升级阶段（`v1` → `v2`）。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-format-v0-to-v1` 仅执行历史持久化格式解码与结构校验，不向模型提供任何提示词或工具。

#### KV Cache 影响

格式迁移仅在离线或恢复阶段运行，不对运行时模型提示词前缀与 KV Cache 造成影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

历史格式恢复以严格校验为先而不做宽松容错猜测：

- 仅负责 `v0` → `v1` 阶段迁移，更高版本转换需接力后续相邻迁移包。
- 遇到非法坐标、非绝对路径约定或未登记事件类型会立即抛出 `SessionFormatError`。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
