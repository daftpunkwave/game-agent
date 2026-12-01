---
description: "基于 token 预算的工具结果保留插件，将超限输出落盘至 ctx.spillStore 并返回带定位符的头尾预览。"
kind: "package-reference"
---

# @game-agent/spill-policy

[English](README.md) | 中文

## 概述

`@game-agent/spill-policy` 挂载于 `tools/post-execute` 与 `tools/ptc-dispatch-log`，用于将超限工具输出限制在配置的 `maxInlineTokens` 估算预算以内。当可保留的文本与图片结果超出 `maxInlineTokens` 时，本插件通过 `ctx.spillStore` 持久化完整格式化输出，并将模型可见内容替换为头尾预览片段、精确省略字节数及 spill 定位通知。插件跳过 `read` 结果、含非文本/图片块的结果及缺少后端的调用，出现异常时仅记录警告并原样保留内联输出。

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

将 `@game-agent/spill-policy` 与 `@game-agent/tools` 以及 `@game-agent/spill-local` 等 `ctx.spillStore` 提供方一同挂载。

### 何时选用

当工具可能返回大段日志、目录清单或多张图片并挤占上下文预算时挂载本插件。若需临时关闭落盘而不删除配置行，可省略 `maxInlineTokens`（`undefined` 时插件作为空操作跳过）。

### 最小配置

`@game-agent/base` 默认以 `maxInlineTokens: 12500` 挂载本插件；负数或非整数值会在加载时抛错：

```yaml
- id: spill-policy
  name: '@game-agent/spill-policy'
  config:
    maxInlineTokens: 12500
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `maxInlineTokens` | `number` | `undefined`（禁用） | 单次工具输出估算保留 token 上限（非负整数），含图片与 spill 通知本身。 |

`Config` schema、通知工具与头尾保留算法详见 [`src/index.ts`](src/index.ts)、[`src/notice.ts`](src/notice.ts) 与 [`src/retention.ts`](src/retention.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本插件以前置优先级注册 `tools/post-execute` 与 `tools/ptc-dispatch-log` 监听器，使下游工具转换先完成结算，再执行 token 预算裁剪。

### 设计理念

- **路由与计价**：文本块通过 `@game-agent/token-meter/estimate` 中的 `estimateContent` 估算，图片块通过会话当前路由模型的 `ctx.get('llm')?.imageRequestPricing(provider, model)` 同步计价。
- **不可分割的头尾保留**：[`src/retention.ts`](src/retention.ts) 在扣除 `GAP` 与最坏情况通知开销后，将剩余预算均分给头尾两端，按 UTF-16 码元边界安全切分字符串并保持图片块不可拆分。
- **持久化与 PTC（程序化工具调用）处理**：`fullText()` 借助 `ctx.attachments` 与 `ctx.fs` 将图片展开为可读附件路径并调用 `ctx.spillStore.saveText()`，再以 `[...]` 与 `formatSpillNotice()` 替换结果；嵌套 PTC 子调用的纯文本路径跳过 `post-execute`，仅约束 `tools/ptc-dispatch-log` 中的持久化副本，使程序内返回值保持完整。
- **尽力而为回退**：缺少 `ctx.spillStore`、缺少会话 ID（`exec.agent.session.header.id`）、缺少图片计价器或 `saveText` 报错时，记录警告并原样返回未裁剪的内联结果。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 函数式插件（`name`、`inject`、`Config`、`apply`），拦截工具结果与 PTC 调度日志 |
| [`src/retention.ts`](src/retention.ts) | 保护 UTF-16 代理对与整张图片的 `retainContent()` 头尾切分器 |
| [`src/notice.ts`](src/notice.ts) | 浏览器安全的 `./notice` 导出（`formatSpillNotice`、`hasSpillNotice`） |
| [`src/types.ts`](src/types.ts) | 避免运行时导入 `@game-agent/tools` 的极简结构类型 `SpillPolicyExec` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Spill 分组总览](../README.zh.md) — spill seam、本地存储与策略的分组概览。
- [`@game-agent/spill`](../spill/README.zh.md) — 定义用于存储超限载荷的 `ctx.spillStore`。
- [`@game-agent/spill-local`](../spill-local/README.zh.md) — 默认的本地文件系统 `ctx.spillStore` 后端。
- [`@game-agent/output-retention`](../../util/output-retention/README.zh.md) — 共享的 `describeOmitted` 省略提示格式化原语。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 拥有 `tools/post-execute` 与 `tools/ptc-dispatch-log` 瀑布式事件钩子。

-----

<a id="model-experience"></a>
## 模型体验

### 工具结果裁剪

#### 模型看到什么

当工具输出未超过 `maxInlineTokens` 时，模型看到原始块；当超过 `maxInlineTokens`（`read` 除外）时，模型看到头部预览、`\n\n[...]\n\n`、尾部预览，以及包含省略字节数、可选省略图片数、`Full formatted result stored at: <locator>.` 与 `<retrievalHint>` 的括号通知。

#### Token 影响

将每次发生 spill 的工具输出及持久化 PTC 调度摘要限制在 `maxInlineTokens` 估算 token 以内，同时将完整文本转移至外部 spill 存储。

#### KV Cache 影响

仅在工具执行返回新结果时生效，完全不改动静态系统提示词（system prompt）、工具定义或既有对话历史，从而保持前缀缓存命中不受干扰。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`tests/spill-policy.spec.ts`](tests/spill-policy.spec.ts) 验证的当前限制如下：

- 省略 `maxInlineTokens` 会静默禁用策略；若 `maxInlineTokens` 小于最坏情况通知文本本身的开销，插件记录警告并保留完整内联输出，而不会发出超出上限的通知。
- 包含除 `text` 与 `image` 之外块类型（如 `reasoning`）的结果、`read` 工具结果以及通过 `decision.value` 替换的结果均不经过 spill。
- 落盘为尽力而为：缺少 `ctx.spillStore`、缺少 `exec.agent.session.header.id`、缺少 `ctx.llm` 图片计价器、图片路径格式化时缺少 `ctx.attachments`/`ctx.fs` 或 `saveText` 失败时，完整输出将保留在对话中。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
