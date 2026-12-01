---
description: "YAML/JSON 配置引入插件（@game-agent/kernel-include）：从外部文件加载嵌套配置树、应用有序补丁、保留 !!js 表达式并安全写回。"
kind: "package-reference"
---

# @game-agent/kernel-include

[English](README.md) | 中文

## 概述

`@game-agent/kernel-include` 提供 `Include` `EntryTree` 插件，在 `@game-agent/kernel-loader` 下加载、修补并持久化外部 YAML 或 JSON 插件配置文件。它支持以 Include 的 YAML 1.2 方言（含 `!!js` 表达式节点）读取 `.yaml`、`.yml` 或 `.json` 文件，按顺序应用 `patches`（`before`、`after`、`replace`、`merge`、`delete`、`insert`），并通过冲突感知日志与原子临时文件重命名将运行时保存的配置变更写回源文件。当 profile 需要基于基础文件叠加补丁或持久化配置修改时，选用本包。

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

在加载器配置条目中挂载 `@game-agent/kernel-include`，即可在子级 `baseUrl` 下挂载外部 YAML/JSON 条目列表及可选叠层补丁。

### 适用场景

当插件条目保存在外部 `.yaml`、`.yml` 或 `.json` 文件中、需要通过 `patches` 组合配置组合包，或需要将运行时配置提交写回磁盘时，选用 `@game-agent/kernel-include`。若仅需内联分组而无需文件支持，请使用 [`@game-agent/kernel-group`](../group/README.zh.md)。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/kernel-include` 并指向目标 `.yaml`、`.yml` 或 `.json` 文件：

```yaml
- id: include-base
  name: '@game-agent/kernel-include'
  config:
    path: './base.yml'
    patches: []
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `path` | `string` | 必填 | 相对 `ctx.baseUrl` 解析的 `.yaml`、`.yml` 或 `.json` 路径（支持 Windows 盘符路径） |
| `initial` | `any[]` | `undefined` | 仅当目标文件不存在（`ENOENT`）时写入的初始条目列表 |
| `patches` | `PatchOptions[]` | `undefined` | 叠加在文件条目之上的有序补丁操作列表 |
| `enableLogs` | `boolean` | 继承父级 | 覆盖当前引入树所属条目的 `EntryTree.enableLogs` 设置 |

`Include`、`parseEntryYaml()`、`stringifyEntryYaml()` 与 `applyEntryPatches()` 见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明 YAML 解析、补丁路由、变更日志与原子写回机制；配置方式见[使用本包](#use-this-package)。

### 设计概念

`Include` 继承 `EntryTree`，设置 `static readonly [EntryGroup.key] = true` 并将 `ctx.baseUrl` 绑定到所引入文件所在目录。`parseEntryYaml()` 基于 YAML 1.2 核心 schema 与自定义 `!!js` `ScalarTag`（`{ __jsExpr: source }`）解析文本，校验未定义别名并通过 `LineCounter` 记录精确行列号。应用 `patches` 时，`applyPatches()` 建立 `PatchIndex` 区分基础文件条目与补丁条目；运行时 `EntryTree.commit()` 变更先记入 `Journal`，由 `routeJournal()` 筛选出属于当前文件的修改，再经 `reconcile()` 与磁盘上的并发改动合并后原子写回（针对 Windows 文件锁提供有限次的 `EACCES`/`EPERM`/`EBUSY` 重试）。外部修改文件后，`refresh()` 会重新加载并在出错时抛出 `ConfigFileError`（`read`/`parse`/`validate`），同时保留当前运行配置树不崩溃。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Include` 服务、`parseEntryYaml()`、`stringifyEntryYaml()`、`entryYamlErrorPosition()` 与 `ConfigFileError` |
| [`src/patch.ts`](src/patch.ts) | `PatchOptions`、`PatchResult`、`applyPatches()` 与 `routeJournal()` |
| [`src/journal.ts`](src/journal.ts) | `Journal`、`diffOptions()`、`mergeRecords()`、`applyJournal()` 与 `reconcile()` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/kernel/`](../README.zh.md) — 微内核分组总览。
- [`@game-agent/kernel-loader`](../loader/README.zh.md) — 驱动 `Include` 的 `EntryTree` 与 `Loader` 宿主运行时。
- [`@game-agent/kernel-group`](../group/README.zh.md) — 无外部文件支持的内联分组替代方案。
- [`@game-agent/kernel-hmr`](../hmr/README.zh.md) — 监听引入配置文件变更并触发 `include.refresh()`。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/kernel-include` 仅管理 YAML/JSON 插件配置文件，不产生 LLM 提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/kernel-include` 不生成任何面向模型的提示词段落或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制体现了 YAML 方言与补丁路由模型的设计边界：

- **仅支持特定扩展名**：`Include` 仅接受 `.json`、`.yaml` 与 `.yml` 文件扩展名，其他扩展名会直接报错。
- **序列化输出禁用 YAML 锚点与别名**：`stringifyEntryYaml()` 设置 `aliasDuplicateObjects: false`，重复对象会被完整展开写出；`parseEntryYaml()` 亦拒绝先于锚点出现的别名。
- **纯补丁注入的条目不会写回基础文件**：`routeJournal()` 仅持久化来自当前引入文件的条目变更，纯由 `patches` 插入的条目修改不会写入磁盘文件。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
