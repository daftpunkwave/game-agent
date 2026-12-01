---
description: "LocalSpillStore 提供方，通过私有的会话级文件、防路径穿越命名及启动期过期清扫实现 ctx.spillStore。"
kind: "package-reference"
---

# @game-agent/spill-local

[English](README.md) | 中文

## 概述

`@game-agent/spill-local` 在本地宿主机文件系统上实现 `ctx.spillStore` 服务（`LocalSpillStore`）。它将每次超限文本以独占方式（`0600`）写入配置 `root` 或 `os.tmpdir()` 下惰性创建的私有目录中按会话哈希划分的子目录（`0700`），并返回绝对文件路径定位符以及 `read`/`grep` 检索指引。激活时，插件启动一次由 fiber 托管的尽力而为清理扫描，删除 `mtime` 严格早于 `cleanupPeriodDays` 的常规 spill 文件，同时跳过符号链接与无关目录。长驻进程仅在启动时清扫一次，不运行周期性定时器。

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

当本地 agent（智能体）需要为 `@game-agent/spill-policy` 或 `@game-agent/session-reference` 提供持久化的本地文件系统 spill 存储时，挂载 `@game-agent/spill-local`。

### 何时选用

在单机部署中且 agent 通过本地文件读取与搜索工具访问 spill 文件时，选用 `@game-agent/spill-local`。若需将 spill 产物（artifact）存入远程对象存储或数据库，请替换为其他 `SpillStore` Service Provider。

### 最小配置

不传配置挂载 `@game-agent/spill-local` 时，系统将在临时目录下创建私有 `game-agent-spill-*` 根目录并使用 30 天过期阈值；也可在 `game-agent.patch.yml` 中显式配置 `root` 与 `cleanupPeriodDays`：

```yaml
- id: spill-local
  name: '@game-agent/spill-local'
  config:
    cleanupPeriodDays: 30
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `root` | `string` | 私有 `os.tmpdir()/game-agent-spill-<6>` | 存放 `session-<12-hex>` spill 目录的根目录；构造时解析为绝对路径。 |
| `cleanupPeriodDays` | `number` | `30` | 启动期清理扫描的天数阈值（非负整数）；设为 `0` 时完全禁用清理。 |

`Config` schema、`saveTextFile` 与清理辅助函数详见 [`src/index.ts`](src/index.ts)、[`src/store.ts`](src/store.ts) 与 [`src/cleanup.ts`](src/cleanup.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

`LocalSpillStore` 将 [`src/store.ts`](src/store.ts) 中不依赖 kernel（插件内核）的独占文件写入原语，与 [`src/cleanup.ts`](src/cleanup.ts) 中通过 `ctx.effect()` 注册的幂等防符号链接启动清扫结合在一起。

### 设计理念

- **防穿越独占写入**：`sessionDir()` 取 `sessionId` 的 `sha256` 前 12 位十六进制字符生成 `session-<hash>`，`encodeSegment()` 将 `.`、`..`、空字符串、`~` 及非安全字符编码为 `~XXXX` 序列，`saveTextFile()` 在 `0o700` 目录内以 `'wx'` 标志和 `0o600` 权限创建 `<random-12-hex>-<encoded>`。
- **完全停稳（quiescence）启动清扫**：激活阶段非阻塞启动单次 `runCleanup` 任务并交由 fiber 的 `ctx.effect()` 清理器持有，从而不阻塞服务就绪，同时保证 fiber 在 dispose（资源释放）时等待清扫任务完全停稳。
- **保守过期策略**：`sweepSpillRoots()` 在 POSIX 上校验目录所有权与祖先目录写权限（`isTrustedDirectory`、`hasProtectedAncestors`），跳过符号链接与非 `session-<12hex>` 目录，仅删除严格早于 `cutoffMs` 的常规文件，并裁剪空会话目录及空的旧默认 `game-agent-spill-<6>` 根目录（绝不删除当前活跃根目录）。

### 源码导航

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSpillStore` 服务、`Config` schema 与 fiber 托管的清理生命周期 |
| [`src/store.ts`](src/store.ts) | `privateRoot()`、`encodeSegment()`、`sessionDir()` 与独占写入器 `saveTextFile()` |
| [`src/cleanup.ts`](src/cleanup.ts) | `discoverDefaultRoots()`、`gatherSweepRoots()` 与 `sweepSpillRoots()` |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [Spill 分组总览](../README.zh.md) — `ctx.spillStore` seam、本地后端与保留策略概览。
- [`@game-agent/spill`](../spill/README.zh.md) — 本包实现的抽象 `SpillStore` Service Definition。
- [`@game-agent/spill-policy`](../spill-policy/README.zh.md) — 向 `ctx.spillStore` 持久化超限工具输出的主要消费方（consumer）。
- [`@game-agent/session-reference`](../../context/session-reference/README.zh.md) — 通过 `ctx.spillStore` 保存超限跨会话引用快照。

-----

<a id="model-experience"></a>
## 模型体验

间接影响，通过 `@game-agent/spill-policy` 与 `@game-agent/session-reference` 作用：`LocalSpillStore.saveText` 返回已保存的绝对路径作为 `locator`，以及 `'Use read with offset/limit, or grep this path to search within it.'` 作为 `retrievalHint`，引导模型按偏移分页或检索本地文件。

#### KV Cache 影响

无直接影响；文件写入在带外执行，仅当调用方将返回的 `SpillRef` 通知嵌入结果时才进入提示词（prompt）。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts)、[`src/store.ts`](src/store.ts) 与 [`src/cleanup.ts`](src/cleanup.ts) 源码验证的当前限制如下：

- 清理扫描仅在插件激活时运行一次；长驻进程不会在运行期间按周期自动过期旧文件。
- 符号链接形态的 `session-*` 目录、会话目录内部的符号链接以及对组或其他用户可写的 POSIX 目录均会被跳过而不会删除。
- POSIX 属主与权限位校验（`0o700`、`0o600`、`isTrustedDirectory`、`hasProtectedAncestors`）在 Windows（`win32`）平台上不生效。
- 省略 `root` 时每次进程启动都会通过 `mkdtempSync` 创建新的 `game-agent-spill-*` 临时目录；恢复会话依赖旧默认目录在 `cleanupPeriodDays` 到期前保持存在。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
