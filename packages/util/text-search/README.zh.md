---
description: "面向内存列表的多语言、忽略宽度与变音符号的 TextSearchIndex，结合词首模糊排序与子串分层匹配。"
kind: "package-library"
---

# @game-agent/util-text-search

[English](README.md) | 中文

## 概述

`@game-agent/util-text-search` 提供 `TextSearchIndex<T>` 与 `localizedValues`，用于对内存列表执行多语言模糊过滤。每个条目可提供 `fuzzy` 键（短名称、标题、标签，按前缀、子串或从词首开始的 `fuzzysort` 子序列匹配）以及 `substring` 键（描述、路径、不透明 ID，仅按连续子串匹配）。规范化会折叠全半角宽度（`NFKC`）、`U+0300`–`U+036F` 组合变音符与带斜杠/横线字母（`ł`、`ø`、`đ`、`ð`、`ı`、`ħ`、`ŧ`），并将驼峰大写边界及汉字/假名/韩文字符视作词首。多词查询要求每个词均命中，分数相同时按构建顺序保留平局顺序。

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

当需要对不可变列表进行跨语种或跨文字系统检索，且希望避免长段描述中出现零散子序列误命中时（由 `@game-agent/session-reference` 及界面列表选择器消费），选用 `@game-agent/util-text-search`。本包为纯内存检索库，不提供 kernel（插件内核）插件接口。

### 入口点

调用 `new TextSearchIndex(items, keys)` 构建索引，通过 `search(query)` 获取排序结果，并在列表变更时调用 `update(nextItems, keys)` 复用未变字符串的预处理缓存。完整签名见 [`src/index.ts`](src/index.ts)。

```ts
import { TextSearchIndex, localizedValues } from '@game-agent/util-text-search'

const index = new TextSearchIndex(entries, (item) => ({
  fuzzy: [...localizedValues(item.title), item.id],
  substring: [item.description],
}))
const results = index.search('cpt')
```

空查询或仅包含组合变音符的查询会直接按引用返回原 `items` 列表；建立索引后，调用方不得就地修改 `items` 或条目键值。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明键规范化、词首子序列约束与分层打分机制；公共约定见[使用本包](#use-this-package)。

### 设计概念

`TextSearchIndex` 在构造时将所有键字符串预处理为 `Preparations`（`fuzzy` 与 `substring` 映射表）；`update()` 会复用仍然存在的字符串预处理结果并丢弃已移除条目，绕过 `fuzzysort` 全局目标缓存以保证内存受界。`strip()` 在折叠 NFKD/NFKC 宽度、`U+0300`–`U+036F` 变音符与带画字母时保留字母大小写，使 `wordStart()` 仍能识别分隔符、无空格文字（`Han`、`Hira`、`Kana`、`Hang`）及驼峰边界。每个按空白切分的查询词取其最高分层得分（`FUZZY_PREFIX = 4`、`FUZZY_SUBSTRING = 3`、`FUZZY_SUBSEQUENCE = 2 + min(score, 0.99)`、`SUBSTRING = 1`），并按需为命中的词首延迟准备 `fuzzysort` 后缀目标。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SearchKeys`、`localizedValues` 与 `TextSearchIndex` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/package-manifest`](../package-manifest/README.zh.md) — 定义供 `localizedValues` 消费的 `LocalizedText` 类型。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/util-text-search` 仅在内存中排序候选条目，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/util-text-search` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于不可变内存索引设计：

- **不支持就地修改列表**：`TextSearchIndex` 按引用持有 `items` 并在 `search()` 时不再重读键值；列表或键发生变化时必须通过 `update()` 生成新索引。
- **仅支持空白分隔的合取词项**：`search()` 按空白切分词项并要求全部命中，不支持布尔 OR 运算符或引号精确短语。
- **保留非组合音标类的文字变体**：仅剥离 `U+0300`–`U+036F` 组合变音符与指定带画拉丁字母，假名浊音符及印度系元音附标会保持区分。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
