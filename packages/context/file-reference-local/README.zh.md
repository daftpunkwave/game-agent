---
description: "基于本地文件系统的 ctx.fileReferences 实现，为每个 agent 维护有界工作区路径模糊搜索索引。"
kind: "package-reference"
---

# @game-agent/file-reference-local

[English](README.md) | 中文

## 概述

`@game-agent/file-reference-local` 在本地 agent（智能体）工作目录（`@game-agent/working-directory`）上实现了 [`ctx.fileReferences`](../file-reference/README.zh.md) 服务 seam。它在可配的索引条目上限与目录黑名单内遍历路径（`maxEntries`、`maxResults`、`excludedDirectories`），为 `@file` 补全返回排序候选路径，且索引阶段绝不读取文件内容。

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

当需要在本地工作区中向终端或 Web 界面提供 `@file` 文件路径自动补全时，选用 `@game-agent/file-reference-local`，并搭配 `@game-agent/file-reference` 与 `@game-agent/working-directory` 使用。

### 最小配置

`@game-agent/file-reference-local` 默认导出 `LocalFileReferenceService`（`inject = ['agents', 'workingDirectory']`），在 [`src/index.ts`](src/index.ts) 与 [`src/search.ts`](src/search.ts) 中接受以下可选字段：

```yaml
- id: file-reference-local
  name: '@game-agent/file-reference-local'
  config:
    maxResults: 20
    maxEntries: 10000
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `maxResults` | `DEFAULT_FILE_SEARCH_MAX_RESULTS` | 单次查询返回的最高排位候选数上限（正安全整数） |
| `maxEntries` | `DEFAULT_FILE_SEARCH_MAX_ENTRIES` | 每个 agent 工作区建立索引的文件与目录总数上限 |
| `excludedDirectories` | `DEFAULT_FILE_SEARCH_EXCLUDED_DIRECTORIES` | 遍历工作区时跳过的目录基名列表 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`LocalFileReferenceService` 为每个活跃 agent 的解析后工作目录惰性构建一个 `WorkspaceFileSearch`，在插件加载时通过 `validateConfig` 严格校验参数，并仅基于路径元数据对候选排序。文件内容在补全阶段始终保持未读状态，交由后续模型调用 `ctx.fs` 读工具按权限读取。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 管理每 agent 搜索索引与提示词 fiber 的 `LocalFileReferenceService` |
| [`src/search.ts`](src/search.ts) | `WorkspaceFileSearch` 有界本地目录遍历、排除过滤与路径匹配排序 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`context/`](../README.zh.md) — 上下文注入包组概览。
- [`@game-agent/file-reference`](../file-reference/README.zh.md) — `ctx.fileReferences` 服务契约与 `@file` 语法规则。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 解析各会话工作区根目录的服务。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；仅当用户选定某个候选路径并插入提示词时以普通路径文本形式进入用户轮次，索引器本身不读取文件内容也不添加系统提示词。

#### KV Cache 影响

路径候选列表在用户确认选中前不进入模型提示词，完全不影响系统前缀与已有轮次的 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

索引上限以交互响应速度优先于超大型仓库全量扫描：

- 当工作区条目数超过 `maxEntries` 时，遍历会在达到上限后截断，且命中 `excludedDirectories` 的目录不会被索引。
- 仅支持通过 `node:fs/promises` 可直接遍历的本地工作区目录。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
