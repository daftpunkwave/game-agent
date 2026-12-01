---
description: "$GAME_AGENT_HOME 与 $GAME_AGENT_AGENTS_HOME 用户数据目录解析、XDG 分类路径拼接、符号化展示标签及 canonicalizeWatchPath 规范化。"
kind: "package-library"
---

# @game-agent/home-paths

[English](README.md) | 中文

## 概述

`@game-agent/home-paths` 解析并格式化 **game-agent** 用户数据目录（`$GAME_AGENT_HOME` / `~/.game-agent`）与共享 agent（智能体）配置根目录（`$GAME_AGENT_AGENTS_HOME` / `~/.agents`）。它支持展开波浪号前缀（`~`、`~/`、`~\`），将空或纯空白环境变量覆写视为未设置，通过 `gameAgentPath` 拼接 XDG 风格分类目录（`config`、`data`、`state`、`cache`、`backup`），并提供绝不泄露本机绝对路径的符号化展示函数（`gameAgentHomeDisplay`、`agentsHomeDisplay`）。此外还提供 `canonicalizeWatchPath`，在启动文件监听前解析符号链接与 Windows 短路径别名。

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

当需要定位持久化用户目录、缓存路径或文件监听根目录时（由 `@game-agent/app-boot`、`@game-agent/attachment-local`、`@game-agent/credentials-local`、`@game-agent/llm-messages`、`@game-agent/shell-env`、`@game-agent/skill-filesystem` 与 `@game-agent/cli` 消费），选用 `@game-agent/home-paths`。本包为纯路径工具库，不提供 kernel（插件内核）插件接口。

### 入口点

使用 `gameAgentPath` 拼接分类路径、使用 `gameAgentHomePath` 拼接顶层路径，或使用 `canonicalizeWatchPath` 规范化监听目标。全部导出常量与辅助函数见 [`src/index.ts`](src/index.ts)。

```ts
import { canonicalizeWatchPath, gameAgentHomeDisplay, gameAgentPath, resolveGameAgentHome } from '@game-agent/home-paths'

const home = resolveGameAgentHome()
const label = gameAgentHomeDisplay(home) // '~/.game-agent' or '$GAME_AGENT_HOME'
const cacheDir = gameAgentPath('cache', 'models')
const watchTarget = await canonicalizeWatchPath(cacheDir)
```

`resolveGameAgentHome` 与 `resolveAgentsHome` 按优先级依次取显式参数、非空环境变量（`GAME_AGENT_HOME` / `GAME_AGENT_AGENTS_HOME`）以及系统主目录。当向上回溯祖先目录遇到非 `ENOENT` 错误，或缺失后缀的最深存在祖先并非可枚举目录时，`canonicalizeWatchPath` 会抛出异常。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明根目录优先级、符号化展示与监听路径规范化逻辑；公共约定见[使用本包](#use-this-package)。

### 设计概念

`resolveRoot` 会过滤空白环境变量值，避免空覆写落入 `resolve('')`（即当前工作目录），并将 `~`、`~/` 与 `~\` 展开至 `os.homedir()`。`gameAgentPath` 将新增数据划分为五类 XDG 风格子目录（`config`、`data`、`state`、`cache`、`backup`），且不在磁盘上主动建目录。`canonicalizeWatchPath` 从 `path.resolve(path)` 起逐级向父目录回溯直到 `realpath` 成功；若存在尚未创建的尾部路径段，则通过 `opendir` 打开并立即关闭已解析的祖先目录，从而在 Windows 与 POSIX 上统一确认其为可枚举目录后再拼回缺失后缀。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 根目录解析、`gameAgentPath`、`gameAgentCachePath`、符号化展示函数与 `canonicalizeWatchPath` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/util/`](../README.zh.md) — `util` 包分组总览。
- [`@game-agent/util-workspace-path`](../workspace-path/README.zh.md) — 浏览器安全的工作区路径与 `game-agent-resource://file/…` URI 辅助函数。

-----

<a id="model-experience"></a>
## 模型体验

无。`@game-agent/home-paths` 仅计算宿主机用户数据路径，不涉及任何面向模型的提示词、消息或工具。

#### KV Cache 影响

无。`@game-agent/home-paths` 不产生任何提示词内容或工具 schema。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制源于无状态路径计算与 Node.js 宿主机依赖：

- **仅限 Node.js 环境**：内部导入 `node:fs/promises`、`node:os` 与 `node:path`；浏览器端代码必须改用 `@game-agent/util-workspace-path`。
- **不主动创建目录**：`gameAgentHomePath`、`gameAgentPath` 与 `gameAgentCachePath` 仅计算规范化绝对路径，不调用 `mkdir`。
- **仅展开当前用户波浪号**：`expandHomePath` 仅识别 `~`、`~/` 与 `~\`，不会展开 `~user/` 形式的他用户路径。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
