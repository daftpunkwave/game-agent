---
description: "零依赖有界输出保留原语（ItemRetainer、TextRetainer），提供精确省略统计、UTF-8 与代理对边界安全及提示格式化函数。"
kind: "package-library"
---

# @game-agent/output-retention

[English](README.md) | 中文

## 概述

`@game-agent/output-retention` 为需要限制上下文体量的工具提供零依赖的有界保留原语。`ItemRetainer<T>` 保留前 `maxItems` 个逻辑条目（`head`）并报告精确的 `seen`、`kept` 与 `Omitted` 计数；`TextRetainer` 按字节限制文本流（`head`、`tail` 或 `headTail`），并在截断处修剪残缺 UTF-8 字节，避免边界产生替换字符。`describeOmitted`、`formatRetentionNotice` 与 `truncateWithoutSplittingSurrogatePair` 负责标准化省略文案与安全 UTF-16 截断，同时将恢复操作文案交由具体工具定义。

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

当工具需要裁剪返回的条目列表或标准输出/响应体字节数时（由 `@game-agent/tool-fs-search`、`@game-agent/tool-str-replace-editor`、`@game-agent/tool-jobs`、`@game-agent/tool-bash-persistent`、`@game-agent/tool-pwsh-persistent`、`@game-agent/session-reference` 与 `@game-agent/spill-policy` 消费），选用 `@game-agent/output-retention`。本包为纯工具库，不提供 kernel（插件内核）插件接口。

### 入口点

使用非负整数预算构造 `ItemRetainer` 或 `TextRetainer`，通过 `push()` 喂入条目或数据块，最后调用 `finish()` 获取保留内容与精确省略元数据。全部策略类型与辅助函数见 [`src/index.ts`](src/index.ts)。

```ts
import { TextRetainer, formatRetentionNotice } from '@game-agent/output-retention'

const retainer = new TextRetainer({ kind: 'headTail', headBytes: 1024, tailBytes: 1024 })
retainer.push('command output chunk\n')
const result = retainer.finish()
const footer = formatRetentionNotice(
  { scope: 'bash stdout', strategy: 'headTail', unit: 'bytes', limit: { head: 1024, tail: 1024 }, kept: Buffer.byteLength(result.text), omitted: result.omittedBytes },
  () => 'Read the spill file for full output.',
)
```

若任一预算字段（`maxItems`、`maxBytes`、`headBytes`、`tailBytes`）为负数或非整数，构造函数将抛错。只要预算裁剪或 UTF-8 边界修剪丢弃了内容，`finish()` 即返回 `omitted.kind === 'exact'`，否则返回 `'none'`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明有界后缀缓冲、UTF-8 边界修剪与省略计数逻辑；公共约定见[使用本包](#use-this-package)。

### 设计概念

`ItemRetainer` 最多保存 `maxItems` 个条目，并在超限后的每次 `push` 递增 `seen` 与 `omittedCount`，确保 `finish()` 始终给出精确省略计数。`TextRetainer` 通过 `TextEncoder` 将字符串编码为字节，在 `prefixChunks` 中收集至多 `prefixCap` 字节，同时在 `suffixChunks` 滑动队列中丢弃完整滑出的前导块、并对单个超长块裁去多余头部字节，使内存占用始终受界于 `suffixCap` 附近。调用 `finish()` 时，若 `omittedAt(total) === 0`，则将前缀与后缀拼接后一次性解码，避免人为切分破坏跨界码点；若确有省略，则由 `trimTrailingPartialUtf8` 与 `trimLeadingContinuationUtf8` 修剪截断处残余字节，并据此更新实际返回的 `omittedBytes.count`。`truncateWithoutSplittingSurrogatePair` 会在 `maxChars` 恰好落在代理对中间时舍弃尾部孤立高代理（`\uD800`–`\uDBFF`）。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `ItemRetainer`、`TextRetainer`、`describeOmitted`、`formatRetentionNotice`、`truncateWithoutSplittingSurrogatePair` 与结果类型 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/spill-policy`](../../spill/spill-policy/README.zh.md) — 基于 `output-retention` 原语构建的 token 预算落盘保留策略。

-----

<a id="model-experience"></a>
## 模型体验

通过各工具包（`@game-agent/tool-fs-search`、`@game-agent/tool-bash-persistent`、`@game-agent/tool-pwsh-persistent`、`@game-agent/spill-policy`）间接产生影响：`TextRetainer`、`ItemRetainer` 与 `formatRetentionNotice` 约束模型可见的工具输出体量，并附加中性的 `Omitted <n> <unit>.` 提示及工具自定义的恢复建议，避免将预算裁剪与上游失败混淆。

#### KV Cache 影响

无。`@game-agent/output-retention` 仅格式化单次调用的工具结果负载，不修改持久化的系统提示词前缀或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于有界内存保留设计：

- **条目保留仅支持 `head` 策略**：`ItemRetainer` 仅实现 `kind: 'head'`（`maxItems`），暂不支持窗口或分组预算。
- **`tail` 与 `headTail` 须消费完整流**：`TextRetainer` 必须读取至流结束并在 `finish()` 时才能输出 `tail` 或 `headTail` 结果。
- **不修复输入中已有的畸形 UTF-8 或孤立代理**：`TextRetainer` 与 `truncateWithoutSplittingSurrogatePair` 仅保证不在自身截断位置产生残缺序列，输入内部原有的畸形字节或孤立代理会原样保留。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
