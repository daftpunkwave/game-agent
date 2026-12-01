---
description: "在 ctx.storage 上注册为 'json' 的 JSON 文件 KV 存储后端（JsonStorageBackend），支持原子整单元（'single'）与按记录文件（'per-record'）两种布局。"
kind: "package-reference"
---

# `@game-agent/storage-json`

[English](README.md) | 中文

## 概述

`@game-agent/storage-json` 在 `ctx.storage` 上注册名为 `'json'` 的 `JsonStorageBackend` 并提供 `storage.backend.json`，在显式配置的 `Config.root` 下以格式化 JSON 文件实现 `kv` 能力面。使用 `single` 布局（默认）的单元通过临时文件、`fsync` 与 `rename` 原子写入 `<root>/<name>.json`。使用 `per-record` 布局的单元将记录存放在 `<root>/<name>/<table>/<key>.json` 与 `global.json`，将损坏或版本不兼容的记录视为缺失、支持 `backupRecord` 并可迁移兼容的旧版 `<name>.json`。`Config.root` 为必填项，且 `per-record` 键名须匹配 `[a-zA-Z0-9_-]+`。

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

将 `storage-json` 与 `@game-agent/storage` 一同挂载，并将 `Config.root` 指向专用目录（例如 `$GAME_AGENT_HOME/storages`），随后在 `@game-agent/storage-domain` 中选择 `'json'`。

<a id="when-to-choose-it"></a>
### 何时选用

当需要可读性良好的 JSON 文件或按记录独立落盘（包括支持 `invalidRecords: 'backup-and-skip'` 所需的 `backupRecord`）时选用本包。若需将大量单元与任意格式键集中存放在单一数据库文件中，请选用 [`@game-agent/storage-sqlite`](../storage-sqlite/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；[`src/index.ts`](src/index.ts) 中 `root` 为必填项，刻意不设 `process.cwd()` 回退：

```yaml
- id: storage-json
  name: '@game-agent/storage-json'
  config:
    root: !!js gameAgentHomePath('storages')
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `root` | `string` | 必填 | 存放 `<unit>.json`（`single`）或 `<unit>/` 目录树（`per-record`）的根目录；以 `0o700` 创建 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`JsonStorageBackend` 校验 `UNIT_NAME_RE` 并通过同步占位 `opening` 阻止重复打开同一单元。在 `src/single-unit.ts` 中，`SingleJsonUnit` 在内存中维护权威状态，若原子写失败则回滚内存变更，并通过 `src/atomic.ts` 的 `writeAtomic`（`0o600` 临时文件、`sync`、`rename` 与 POSIX `fsyncDirectory`）覆盖 `<root>/<name>.json`。在 `src/per-record-unit.ts` 中，`PerRecordJsonUnit` 不保留内存状态，要求键名匹配 `/^[a-zA-Z0-9_-]+$/`，将不可解析或版本未获认可的单条文件视作缺失，在 `deleteRecords` 中先重命名为 `*.deleting` 并在恢复失败时进入 `unknown-state`，提供 `backupRecord`（`<key>.json.bak.<YYYYMMDDHHmm>`），并在尚未存在新目录树时从旧版 `<name>.json` 执行一次性引导迁移。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`JsonStorageBackend` 与注册 `'json'` 的 `apply` |
| [`src/single-unit.ts`](src/single-unit.ts) | `openSingleUnit` 与整文件原子写入 `SingleJsonUnit` 实现 |
| [`src/per-record-unit.ts`](src/per-record-unit.ts) | `openPerRecordUnit`、`PerRecordJsonUnit`、`backupRecord` 与旧版文件引导迁移 |
| [`src/format.ts`](src/format.ts) | 格式化 `single` 与 `per-record` JSON 序列化/解析器 |
| [`src/atomic.ts`](src/atomic.ts) | `writeAtomic`（临时文件 + fsync + 重命名）与 POSIX `fsyncDirectory` |
| [`locale/en.json`](locale/en.json) | 英文后端元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文后端元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/storage`](../storage/README.zh.md) — `KvFacet`、`KvUnit` 与 `StorageError` 约定。
- [`@game-agent/storage-domain`](../storage-domain/README.zh.md) — 路由至 `'json'` 并串行化写入的域数据层。
- [`@game-agent/storage-sqlite`](../storage-sqlite/README.zh.md) — 注册名为 `'sqlite'` 的备选 SQLite 后端。

-----

<a id="model-experience"></a>
## 模型体验

无直接或间接影响：`JsonStorageBackend` 仅面向存储消费方持久化不透明 JSON 单元文件，不涉及模型提示词、工具或 `SessionSurface`。

#### KV Cache 影响

磁盘 JSON 读取与原子覆盖写入完全独立于模型请求表面之外，不影响 KV Cache 前缀状态。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/atomic.ts`](src/atomic.ts) 与 [`src/per-record-unit.ts`](src/per-record-unit.ts) 源码核验的当前边界：

- `Config.root` 无默认值且必须显式配置；每个单元假定仅由单进程通过调用方写链串行访问（最后写入胜出）。
- 在 `per-record` 布局下，记录键名会作为文件名片段，必须符合 `^[a-zA-Z0-9_-]+$`（其他字符将被拒绝）；且仅 `per-record` 单元实现 `backupRecord`，`single` 单元不提供该方法。
- `per-record` 模式下跨多文件的 `deleteRecords` 在返回前不具备崩溃原子性；若暂存失败后的恢复过程再次出错，单元会进入 `unknown-state`。
- 在 Windows 上，由于不支持以 `O_RDONLY` 打开目录句柄，`fsyncDirectory` 直接空操作返回。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
