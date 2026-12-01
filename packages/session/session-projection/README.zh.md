---
description: "可扩展的会话投影注册表服务（ctx.sessionProjections），将持久化会话事件日志折叠为各领域当前派生状态。"
kind: "package-reference"
---

# @game-agent/session-projection

[English](README.md) | 中文

## 概述

`@game-agent/session-projection` 提供 `SessionProjectionRegistry`（`ctx.sessionProjections`），使各功能插件能够将持久化 `SessionEvent` 日志增量折叠为强类型的会话状态投影（`ProjectionDefinition`）。它通过 `./types` 导出可合并扩展的 `SessionProjectionMap` 类型表，提供实时快照（`snapshot`、`stateOf`、`onChanged`、`onEventChanged`）、摘要缓存读取（`cachedSnapshot`）以及检查点恢复能力（`restore`、`hydrate`）。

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

每当插件需要将耐久会话日志折叠为增量状态视图（如 `sessionStats`、`sessionTitle`、`turnOutline`、`tokenMeter`、`workingDirectory` 或 `actionCards`）时，依赖 `@game-agent/session-projection`。前端包应仅导入纯类型出口 `./types`。

### 最小配置

`@game-agent/session-projection` 默认导出 `SessionProjectionRegistry`（`ctx.sessionProjections`），无需配置字段（`config: {}`）：

```ts
import SessionProjectionRegistry from '@game-agent/session-projection'

ctx.plugin(SessionProjectionRegistry)
```

`register`、`snapshot`、`stateOf`、`onChanged` 与检查点恢复 API 见 [`src/index.ts`](src/index.ts)，`SessionProjectionMap` 扩展定义（`./types`）见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

通过在单一服务 `ctx.sessionProjections` 上集中驱动所有注册的折叠单元，界面展示、标题生成、压缩阈值触发与搜索控制器无需各自重复扫描整段会话日志。每个 `ProjectionDefinition` 以声明式版本 schema 配对纯函数 `init` / `apply` 归约器，并与 `@game-agent/session-projection-cache` 对接实现 `restoreFloor` 与 `hydrate` 增量续算。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionProjectionRegistry`（`ctx.sessionProjections`）注册、快照查询与检查点协同 |
| [`src/types.ts`](src/types.ts) | 可扩展类型映射表 `SessionProjectionMap` 与摘要排除契约（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-projection-cache`](../session-projection-cache/README.zh.md) — 基于 `storageDomain` 的持久投影检查点缓存。
- [`@game-agent/session`](../../core/session/README.zh.md) — 驱动投影折叠的仅追加 `SessionEvent` 源服务。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；下游上下文插件（如 `@game-agent/time-context`、`@game-agent/compaction-basic`、`@game-agent/working-directory`）会读取投影状态以决定提示词注入时机，但本注册表自身不向模型写入提示词或工具。

#### KV Cache 影响

本服务仅在内存中归约事件日志，自身不改变任何提示词内容，对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

投影结果一致性依赖纯函数归约与检查点协同：

- 各个投影单元的 `apply` 必须是严格确定性的纯归约逻辑；携带副作用会破坏历史日志冷重放一致性。
- 单独挂载时状态仅驻留内存，需要结合 `@game-agent/session-projection-cache` 或从持久日志重算才能跨重启保留。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
