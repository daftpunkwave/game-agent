---
description: "基于 storageDomain 的持久会话投影检查点缓存（ctx.sessionProjectionCache），支持节流异步写回与快速冷读取。"
kind: "package-reference"
---

# @game-agent/session-projection-cache

[English](README.md) | 中文

## 概述

`@game-agent/session-projection-cache` 通过 `inject = ['storageDomain', 'sessionProjections', 'sessions']` 实现 `SessionProjectionCache`（`ctx.sessionProjectionCache`），将各个投影单元的检查点按 `per-record` 布局持久存入 `session_projcache` 存储域。它在会话创建、`turn/end` 与释放三个必写节点之外提供按 `writeEveryEvents` 与 `writeIntervalMs` 节流的写后缓冲，写故障时柔和自愈，显著加速历史列表冷读（`cachedSnapshot`）。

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

当宿主需要快速列举大量历史会话或即刻展示投影快照（`sessionStats`、`sessionTitle`、`turnOutline`）而不必每次全量扫盘重算时，挂载 `@game-agent/session-projection-cache`（已内置于 `@game-agent/base`）。

### 最小配置

`@game-agent/session-projection-cache` 在 [`src/index.ts`](src/index.ts) 中要求显式传入正整数 `writeEveryEvents` 与 `writeIntervalMs`：

```yaml
- id: session-projection-cache
  name: '@game-agent/session-projection-cache'
  config:
    writeEveryEvents: 50
    writeIntervalMs: 5000
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `writeEveryEvents` | （必填） | 两次强制检查点之间累计提交事件数达到该值时触发异步落盘 |
| `writeIntervalMs` | （必填） | 脏检查点在后台节流写回前允许驻留的最长毫秒数 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`projectionCacheDomainSpec`（`spec.ts`）声明了一张以 `SessionId` 为主键的 `sessions` 表，保存 `{ ver, seq, val }` 投影记录及血缘身份 `checkpointIdentity`。`SessionProjectionCache` 监听 `sessionProjections` 与 `sessions`，按周期与轮次边界执行异步写回，并对缓存写入采用 fail-soft 策略——失败仅记警告而不中断主流程，并在下次写回或日志重算时自动修复。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionProjectionCache`（`ctx.sessionProjectionCache`）、`Config`、节流调度与冷加载水合 |
| [`src/spec.ts`](src/spec.ts) | `projectionCacheDomainSpec`、`CheckpointRecord` 与 `checkpointIdentity` 表结构定义 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`session/`](../README.zh.md) — 会话持久化与投影包组概览。
- [`@game-agent/session-projection`](../session-projection/README.zh.md) — 本缓存插件所支撑的 `ctx.sessionProjections` 注册表。
- [`@game-agent/storage-domain`](../../storage/storage-domain/README.zh.md) — 承接 `session_projcache` 存储域的底层服务。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/session-projection-cache` 仅在宿主端存储投影检查点，不向模型添加系统提示词或工具。

#### KV Cache 影响

本包只加速宿主机投影查询，对 LLM 上下文前缀与 KV Cache 复用无任何影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

异步节流写入在吞吐与强实时一致性之间作出明确权衡：

- `writeEveryEvents` 与 `writeIntervalMs` 均必须显式配置为正整数，否则加载期校验报错。
- 依赖 `storageDomain`、`sessionProjections` 与 `sessions`；缓存属于加速派生物，写入异常不会阻断对话但可能使下次冷启多扫描少量增量事件。
- 如果持久化 flush 等待期间出现更新的检查点切片，旧写入会被丢弃，不会覆盖更新的行。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
