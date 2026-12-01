---
description: "抽象 ctx.spillStore Service Definition，为超限工具输出与会话引用文本定义 saveText 持久化契约及 SpillRef 定位符。"
kind: "package-reference"
---

# @game-agent/spill

[English](README.md) | 中文

## 概述

`@game-agent/spill` 定义了抽象的 `SpillStore` 服务（`ctx.spillStore`）及安全类型词汇（`SaveTextSpill`、`SpillRef`、`SpillLocator`），用于在提示词窗口之外持久化超限文本。消费方（consumer）传入会话归属、来源描述、建议文件名与完整 UTF-8 文本调用 `ctx.spillStore.saveText()`，并获得不透明定位符、精确字节数与检索指引。本包仅定义 seam 契约；本地文件持久化由 `@game-agent/spill-local` 提供，工具输出裁剪由 `@game-agent/spill-policy` 负责。按 kernel（插件内核）唯一服务规则，在同一 `Context` 上挂载两个 `SpillStore` 提供方将抛错。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

继承 `SpillStore` 以构建自定义存储后端，或在需要按需落盘超限文本的插件中通过 `ctx.get('spillStore')` 可选读取该服务。

### 何时选用

在开发新的存储后端（如远程或数据库 spill 存储）或需要消费 `ctx.spillStore` 而不想耦合 `@game-agent/spill-local` 时依赖 `@game-agent/spill`。实际 profile 部署应挂载具体 Service Provider（例如 `@game-agent/spill-local`），而非直接挂载本抽象基类。

### 最小配置

`@game-agent/spill` 是抽象 `Service` 子类（`super(ctx, 'spillStore')`），无运行时 `Config`。具体提供方通过继承后经 `ctx.plugin(...)` 挂载：

```ts
import type { Context } from '@game-agent/kernel'
import SpillStore, { type SaveTextSpill, type SpillRef, SpillLocator } from '@game-agent/spill'

export class CustomSpillStore extends SpillStore {
  constructor(ctx: Context) {
    super(ctx)
  }

  async saveText(input: SaveTextSpill): Promise<SpillRef> {
    return { locator: SpillLocator(`memory://${input.owner.sessionId}/${input.suggestedName}`), bytes: Buffer.byteLength(input.content, 'utf8'), retrievalHint: 'Fetch by locator.' }
  }
}
```

完整的 `SpillStore` 约定、`SpillSource` 与 `SpillOwner` 规则详见 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`SpillStore` 仅暴露单一异步方法 `saveText(input)`，将底层存储机制与保留策略、检索策略彻底解耦。

### 设计理念

- **极简单方法 seam**：`SpillStore` 刻意只声明 `saveText`；token 预算保留归 `@game-agent/spill-policy`，省略提示格式化归 `@game-agent/output-retention`，读取与搜索由具体工具包实现。
- **按会话隔离归属**：`SaveTextSpill.owner.sessionId` 允许后端按产生会话分目录或分命名空间存储；分叉（fork）出的子会话在继承历史日志中的已有定位符时不复制旧产物（artifact），后续新产生的 spill 则写入子会话 id 下。
- **显式失败拒绝**：后端在存储失败（权限不足、`ENOSPC`、服务不可用）时必须使 `saveText` 拒绝，由调用方决定是否降级保留内联输出。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SpillStore` 抽象 `Service` 类及 `Context['spillStore']` 声明扩展 |
| [`src/types.ts`](src/types.ts) | `SpillLocator`、`SpillOwner`、`SpillSource`、`SaveTextSpill` 与 `SpillRef` 类型定义 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Spill 分组总览](../README.zh.md) — 存储 seam、本地后端与保留策略的整体导航。
- [`@game-agent/spill-local`](../spill-local/README.zh.md) — 具备 `0700`/`0600` 权限控制与启动清扫的本地文件系统 `SpillStore` 实现。
- [`@game-agent/spill-policy`](../spill-policy/README.zh.md) — 消费 `ctx.spillStore` 以约束超限工具结果。
- [`@game-agent/session-reference`](../../context/session-reference/README.zh.md) — 消费 `ctx.spillStore` 保存完整的跨会话引用快照。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/spill-policy` 与 `@game-agent/session-reference` 作用：`ctx.spillStore.saveText()` 返回包含 `locator`、`bytes` 与 `retrievalHint` 的 `SpillRef`，调用方将其写入模型可见的截断通知中，以便模型按需读取完整内容。

#### KV Cache 影响

无直接影响；该服务本身不向模型请求追加消息或工具声明。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/types.ts`](src/types.ts) 源码验证的当前限制如下：

- 仅提供抽象 `Service` 定义（`saveText`）；若未加载 `@game-agent/spill-local` 等具体提供方而直接实例化本抽象类，将无法满足服务契约。
- `SpillStore` 不提供读取、检索、列举或过期接口；后续检索依赖符合各后端 `retrievalHint` 的外部工具。
- `SpillSource`（`tool` 或 `session-reference`）仅作描述性元数据，不承担访问控制校验。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
