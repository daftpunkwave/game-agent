---
description: "原生 V4 工具角色消息迁移包：实现 V3 到 V4 升级、投递校验以及历史子智能体事实透传。"
kind: "package-library"
---

# @game-agent/session-format-v3-to-v4

[English](README.md) | 中文

## 概述

`@game-agent/session-format-v3-to-v4` 实现从 `V3` 到当前 `V4` 会话格式的最终相邻升级步骤，导出 `releasedV4SessionFormatCodec`、`sessionFormatV3ToV4`、`createSessionFormatV3ToV4`、`RELEASED_V3_EVENT_TYPES` 以及原生工具角色提升函数 `liftToolResult`。它无损迁移开发者消息、系统消息、中断轮次与子代理历史事实，并在还原时严格拦截已废弃的旧语法。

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

在 `@game-agent/session-format-catalog`、`@game-agent/session-persistence-jsonl` 或升级验证测试中将已发布的 `V3` 会话文件迁移至 `V4` 时选用本包。本包为纯格式迁移库，不注册任何内核插件。

### 入口点

从 [`src/index.ts`](src/index.ts) 导入 `releasedV4SessionFormatCodec`、`sessionFormatV3ToV4`、`createSessionFormatV3ToV4` 或 `restoreReleasedV4Artifact`：

```ts
import { createSessionFormatV3ToV4, releasedV4SessionFormatCodec } from '@game-agent/session-format-v3-to-v4'
```

检测到废弃旧包装语法、非法 tool-role 配对或破坏的生命周期关系时，均会确定性地抛出 `SessionFormatError` 或 `SessionFormatUnsupportedMigrationError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`V4` 格式将工具返回提升为一等 `tool` 角色消息（`tool-role.ts`），显式隔离开发者消息、系统消息与插件归属来源（`developer.ts`、`system-message.ts`、`sources.ts`），同时在保留未闭合中断尾事务的前提下校验生命周期配对完整性（`fork-result.ts`、`relationships.ts`），并通过 `facts.ts` 将子会话事实附加进历史归档。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，汇总 `V3`/`V4` 编解码、`sessionFormatV3ToV4` 与校验器 |
| [`src/codec.ts`](src/codec.ts) | `releasedV4SessionFormatCodec` 与 `assertV4RowAdmission` |
| [`src/migration.ts`](src/migration.ts) | `sessionFormatV3ToV4` 与 `createSessionFormatV3ToV4` 升级管线 |
| [`src/tool-role.ts`](src/tool-role.ts) 与 [`src/content.ts`](src/content.ts) | `liftToolResult` 原生 V4 工具消息提升与内容字段迁移 |
| [`src/developer.ts`](src/developer.ts)、[`src/system-message.ts`](src/system-message.ts)、[`src/sources.ts`](src/sources.ts) | 开发者/系统消息与插件消息来源重写 |
| [`src/facts.ts`](src/facts.ts) 与 [`src/extension-identities.ts`](src/extension-identities.ts) | 历史子目录事实提取与冻结的 `RELEASED_V3_EVENT_TYPES` 词表 |
| [`src/relationships.ts`](src/relationships.ts)、[`src/retired-syntax.ts`](src/retired-syntax.ts)、[`src/validation.ts`](src/validation.ts) | V4 生命周期校验、投递验证与废弃语法阻断 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与格式迁移包组概览。
- [`@game-agent/session-format-catalog`](../session-format-catalog/README.zh.md) — 组合全部 `v0` → `v4` 迁移链的静态目录。
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.zh.md) — 在读写阶段集成 `v3-to-v4` 编解码器的 JSONL 存储后端。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；恢复旧版会话并重新续聊时，V3 工具封装会被统一转换为原生 V4 tool-role 消息提交给模型，迁移库本身不引入提示词或工具。

#### KV Cache 影响

格式迁移仅在冷加载阶段完成，不会在活跃对话轮次中引发额外提示词抖动或 KV Cache 失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

V4 格式提升执行严格不变量核查并对退役语法坚持硬拒绝：

- 即使部分物理行恢复后仍检测到退役旧语法（`retired-syntax.ts`），迁移器也会显式拒绝对话恢复。
- 仅承接 `V3` 输入，更早代次需提前经过 `v0-to-v1`、`v1-to-v2` 与 `v2-to-v3` 串联升级。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
