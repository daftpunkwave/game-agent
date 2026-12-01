---
description: "构建期静态生成的官方会话格式目录，独立于已挂载插件提供 v0 至 v4 编解码与迁移组合。"
kind: "package-library"
---

# @game-agent/session-format-catalog

[English](README.md) | 中文

## 概述

`@game-agent/session-format-catalog` 将 **game-agent** 已发布的各代会话格式（`v0` 至 `v4`）编解码器与迁移链预先组装为静态目录，使持久化后端无需依赖当前挂载哪些插件即可无损恢复历史会话。包内导出 `sessionFormatCatalog`、`createSessionFormatCatalogWithChildren`、`historicalSessionFormatCatalog` 以及面向浏览器的纯解释器入口 `./message-projections`。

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

当持久化后端（如 `session-persistence-jsonl`）或离线检查工具需要在不启动完整内核插件树的前提下解码、校验与升级 `v0`–`v4` 历史会话产物时，调用 `@game-agent/session-format-catalog`。

### 入口点

从 [`src/index.ts`](src/index.ts) 或 [`src/message-projections.ts`](src/message-projections.ts) 导入目录或只读投影：

```ts
import { sessionFormatCatalog, historicalSessionFormatCatalog } from '@game-agent/session-format-catalog'
import { currentSessionMessageProjections } from '@game-agent/session-format-catalog/message-projections'
```

`sessionFormatCatalog` 会与当前 `@game-agent/session` 的 `SESSION_FORMAT_VERSION` 严格对齐，遇到不支持版本抛出 `SessionFormatUnsupportedMigrationError`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`src/generated.ts` 由脚本在构建期生成，将核心会话事件类型 `KNOWN_SESSION_EVENT_TYPES` 与各阶段迁移绑定在一起避免手工漏改。`historical.ts` 提供历史态目录以便在不触发递归打开当前会话的前提下预检父子迁移依赖；`children.ts` 注入子会话证据（`createSessionFormatCatalogWithChildren`）；`message-projections.ts` 导出纯前端安全的消息回放解释器。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 公共出口，汇总目录与 `SessionFormatUnsupportedMigrationError` |
| [`src/generated.ts`](src/generated.ts) | 由脚本生成的静态目录，绑定 `KNOWN_SESSION_EVENT_TYPES` |
| [`src/children.ts`](src/children.ts) | `createSessionFormatCatalogWithChildren` 绑定父子迁移证据 |
| [`src/historical.ts`](src/historical.ts) | `historicalSessionFormatCatalog` 无递归历史前置恢复 |
| [`src/current.ts`](src/current.ts) | `validateInstalledCurrentSessionHeader` 与当前格式产物校验 |
| [`src/message-projections.ts`](src/message-projections.ts) | `./message-projections` 纯消息回放投影器列表 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与迁移包组概览。
- [`@game-agent/session-format`](../session-format/README.zh.md) — 底层相邻迁移链引擎。
- [`@game-agent/session-format-v3-to-v4`](../session-format-v3-to-v4/README.zh.md) — 目录中最新的 `v3` 至 `v4` 迁移步骤。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；恢复与迁移后的历史日志通过 `currentSessionMessageProjections` 投影为可读模型对话上下文，本目录自身不添加提示词或工具。

#### KV Cache 影响

格式目录仅在会话加载与恢复校验阶段生效，不改变已组装会话的消息前缀或 KV Cache 状态。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

静态目录严格与当前内置会话版本绑定：

- 核心事件词汇变化时须由生成器脚本重生成 `src/generated.ts`，禁止手改生成文件。
- `session-persistence-jsonl` 在实例化时会断言 `sessionFormatCatalog.currentVersion === SESSION_FORMAT_VERSION`，版本不一致会立即拒绝启动。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
