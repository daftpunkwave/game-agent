---
description: "将跨会话快照引用解析为受字节预算约束、标签安全的非可信上下文块，并支持超限 spill 落盘。"
kind: "package-reference"
---

# @game-agent/session-reference

[English](README.md) | 中文

## 概述

`@game-agent/session-reference` 提供 `SessionReferenceResolver`（`ctx.sessionReferenceResolver`），允许用户在消息中通过 `session://` 引用最多 3 个历史会话。该服务借助 `sessionQuery` 发现带标题候选会话、投影目标会话消息、按活跃模型窗口比例（最低 64 KiB）严格限制 UTF-8 字节预算、超出时经由 `@game-agent/spill` 落盘，并以防标签注入的 JSON 形式作为非可信数据序列化给模型。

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

当用户或宿主界面需要引用历史会话片段（`formatSessionReferenceMention`），同时必须防止被引用会话中的文本伪造系统提示词标记并严格控制上下文字节开销时，选用 `@game-agent/session-reference`。

### 最小配置

`@game-agent/session-reference` 导出 `SessionReferenceResolver`（`inject = ['sessionQuery', 'sessions', 'sessionProjections']`），并通过 `./typert` 与 `./remote` 暴露远程查询方法。[`src/config.ts`](src/config.ts) 与 [`src/index.ts`](src/index.ts) 中所有配置均提供默认值：

```yaml
- id: session-reference
  name: '@game-agent/session-reference'
  config:
    maxReferences: 3
    candidateLimit: 20
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `maxReferences` | `MAX_REFERENCES`（`3`） | 单条用户消息最多引用的不同源会话数量（`1..3`） |
| `candidateLimit` | `DEFAULT_CANDIDATE_LIMIT` | 向宿主选择器返回的候选会话数量上限 |
| `maxReferenceBytes` | 按模型动态计算（最低 64 KiB） | 显式覆盖单个引用会话的最大 UTF-8 字节预算 |
| `referenceContextFraction` | `DEFAULT_REFERENCE_CONTEXT_FRACTION` | 为引用快照分配的活跃模型上下文窗口比例 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`listCandidates` 结合 `sessionQuery` 与标题投影利用 `@game-agent/util-text-search` 构建可检索候选索引。组装消息时，`prepare` 调用 `retainReferencedSession` 提取目标会话表面消息（过滤合成压缩检查点）并裁剪至预算字节内；发生省略时由 `prepareReferenceOmission` 通过 `ctx.spillStore` 写入完整 spill 文件并附带 `REFERENCE_WARNING`，最终通过 `stringifyTagSafeJson`（`serialization.ts`）防止源内容闭合或伪造 XML 样式提示词标签。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 实现 `SessionReferenceResolver`（`ctx.sessionReferenceResolver`）、远程候选导出与 `prepare` 管线 |
| [`src/config.ts`](src/config.ts) | 定义 `MAX_REFERENCES`、默认预算常量、`Config` 与 `SessionReferenceError` |
| [`src/projection.ts`](src/projection.ts) | 实现 `retainReferencedSession` 消息提取与字节预算裁剪 |
| [`src/spill.ts`](src/spill.ts) | 实现 `prepareReferenceOmission` 与 `REFERENCE_WARNING` 落盘兜底 |
| [`src/serialization.ts`](src/serialization.ts) | 实现 `stringifyTagSafeJson`，对类 XML 标签序列安全转义 |
| [`src/uri.ts`](src/uri.ts) | `SESSION_REFERENCE_SCHEME` URI 及提及文本编解码 |
| [`src/types.ts`](src/types.ts) | 客户端安全的请求、候选与结果类型定义（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`context/`](../README.zh.md) — 上下文注入包组概览。
- [`@game-agent/session-query`](../../session-query/session-query/README.zh.md) — `SessionReferenceResolver` 注入的跨会话检索契约。
- [`@game-agent/spill`](../../spill/spill/README.zh.md) — 为被截断引用保存完整原文的 spill 存储服务。

-----

<a id="model-experience"></a>
## 模型体验

### 用户消息中的会话引用块（`prepare`）

#### 模型看到什么

被引用的会话以经过标签安全转义的结构化 JSON 快照形态附加于用户轮次消息中；若快照超出预算触发省略，还会附带 spill 警告及可检回的完整日志路径。

#### Token 影响

单条用户消息最多注入 `maxReferences`（`3`）个快照，每个快照严格受 `maxReferenceBytes` 或模型上下文 `referenceContextFraction`（配合 64 KiB 下限）约束。

#### KV Cache 影响

快照仅作为持久化块附加在引用发生的用户轮次中，不修改不可变系统前缀，后续轮次可继续复用前置 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

引用安全与容量受限于宿主服务及配额上限：

- 硬编码上限 `MAX_REFERENCES`（`3`）会拒绝单条消息引用超过三个独立源会话的请求。
- 依赖 `ctx.sessionQuery`、`ctx.sessions` 与 `ctx.sessionProjections` 完成历史会话发现与消息投影。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
