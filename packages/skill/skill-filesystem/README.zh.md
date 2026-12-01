---
description: "面向 ctx.skills 的本地文件系统 SkillProvider，从项目、自定义、用户与内置根目录发现目录包和扁平 Markdown 技能并提供 Chokidar 监听。"
kind: "package-reference"
---

# `@game-agent/skill-filesystem`

[English](README.md) | 中文

## 概述

`@game-agent/skill-filesystem` 在 `ctx.skills` 上注册 `FileSystemSkillProvider`，从项目根目录（`.game-agent/skills`、`.agents/skills`）、自定义根目录（`customSkillDirs`）、用户根目录（`$GAME_AGENT_HOME/skills`、`$GAME_AGENT_AGENTS_HOME/skills`）与内置根目录发现 `<dir>/SKILL.md` 技能包与顶层 `*.md` 文件。它负责解析 YAML frontmatter（`name`、`description`、`whenToUse`、`disable-model-invocation`、`user-invocable`），在挂载 `ctx.fs` 时委托读取非内置文件，通过 Chokidar 与祖先目录轮询监听变更，并响应 `fs/observed` 编辑事件立即失效缓存。扫描仅检查直接子项（`depth: 1`）。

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

当 `ctx.skills` 需要从工作区、用户主目录、自定义路径或 `$GAME_AGENT_BUNDLED_SKILL_DIR` 加载本地 Markdown 技能（skill）时，挂载 `skill-filesystem`。

<a id="when-to-choose-it"></a>
### 何时选用

选用 `@game-agent/skill-filesystem` 作为 `@game-agent/skill` 的标准本地磁盘提供方。若需要以独立提供方名称加载隔离的自定义技能目录，可传入不同的 `providerName` 并设置 `includeDefaultRoots: false` 多实例挂载。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载（全部配置项均为可选，默认值见 [`src/index.ts`](src/index.ts)）：

```yaml
- id: skill-filesystem
  name: '@game-agent/skill-filesystem'
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `providerName` | `string` | `'filesystem'` | 唯一提供方名称（`minLength: 1`） |
| `includeDefaultRoots` | `boolean` | `true` | 是否包含项目、用户及环境变量内置默认根目录 |
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` / `~/.game-agent` | 用户根目录基址（扫描 `<gameAgentHome>/skills`，跳过 `.system`） |
| `agentsHome` | `string` | `$GAME_AGENT_AGENTS_HOME` / `~/.agents` | 共享用户根目录基址（扫描 `<agentsHome>/skills`） |
| `customSkillDirs` | `string[]` | `[]` | 位于项目根与用户根之间（`rank: 300`）的附加技能目录 |
| `watch` | `boolean` | `true` | 是否启用 Chokidar 根目录监听与缺失目录祖先探测 |
| `watchUsePolling` | `boolean` | `false` | 是否强制 Chokidar 使用轮询而非系统原生监听 |
| `watchStabilityThresholdMs` | `number` | `200` | 正整数，`awaitWriteFinish` 写入稳定等待阈值（毫秒） |
| `watchPollIntervalMs` | `number` | `100` | 正整数，Chokidar 与祖先目录 `watchFile` 的轮询间隔（毫秒） |
| `watchMaxProjects` | `number` | `128` | 正整数，同时保留监听器（watcher）的项目根目录上限 |
| `watchFollowSymlinks` | `boolean` | `true` | Chokidar 监听是否跟随符号链接 |
| `bundledSkillDir` | `string` | `$GAME_AGENT_BUNDLED_SKILL_DIR`（启用默认根时） | 受信宿主内置技能目录，优先级为 `BUNDLED_SKILL_RANK`（`600`） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`FileSystemSkillProvider` 按固定 rank 排列扫描根目录：`project-game-agent`（`100`）与 `project-agents`（`200`，从 `cwd` 向上查找最近 `.git` 祖先）、`custom`（`300`）、`user-game-agent`（`400`，跳过 `.system`）、`user-agents`（`500`）以及 `bundled`（`600`，`trustedHost: true`）。针对非内置根目录，若存在 `ctx.get('fs')` 则通过 `ctx.fs` 列举与读取，否则使用 `node:fs/promises`。`parseFrontmatter` 强制校验 kebab-case `name`、非空 `description` 与规范布尔键 `disable-model-invocation` / `user-invocable`（拒绝旧版驼峰键名）。`SkillWatchManager` 将活跃项目监听器限制在 `watchMaxProjects` 内，对尚未创建的根目录在最近存在祖先上挂载 `fs.watchFile`，并在 `'edit'` / `'write'` 触发 `fs/observed` 时同步失效缓存。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`apply`、`FileSystemSkillProvider`、frontmatter 解析器与 `SkillWatchManager` |
| [`locale/en.json`](locale/en.json) | 英文提供方元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文提供方元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/skill`](../skill/README.zh.md) — `SkillRegistry`（`ctx.skills`）、`SkillProvider` 约定与 `SkillError`。
- [`@game-agent/tool-skill`](../tool-skill/README.zh.md) — 将本地发现的技能呈递给模型与 `/<name>` 用户调用。
- [`@game-agent/fs`](../../fs/fs/README.zh.md) — 用于根目录解析、文件读取与 `fs/observed` 缓存失效的可选 `ctx.fs` 接口。
- [`@game-agent/home-paths`](../../util/home-paths/README.zh.md) — 解析 `gameAgentHome`、`agentsHome` 与规范监听路径。

-----

<a id="model-experience"></a>
## 模型体验

间接通过 `ctx.skills` 与 `@game-agent/tool-skill` 等消费方产生作用，由消费方将发现的 `SkillSummary` 元数据与 `SKILL.md` 正文（带 `resourceBase.kind === 'directory'`）投递给模型。

#### KV Cache 影响

磁盘扫描与文件监听器仅在磁盘变更或 `fs/observed` 事件时失效 `ctx.skills` 内存缓存；只有当消费方因此更新会话中的技能目录消息时才会引起 KV Cache 变化。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 源码核验的当前边界：

- 发现逻辑仅读取各根目录下直接子目录中的 `SKILL.md` 与直接顶层 `*.md` 文件（`depth: 1`），更深层嵌套子目录中的文件不会被扫描。
- 缺少有效 YAML frontmatter、kebab-case `name`、非空 `description` 或使用旧版驼峰键（`disableModelInvocation`、`modelInvocable`、`userInvocable`）的文件会被记录警告并忽略。
- 当保留的不同项目根目录超过 `watchMaxProjects`（默认 `128`）时，最旧的项目监听器会被逐出并触发目录缓存失效。
- `user-game-agent` 根目录会自动跳过 `.system` 条目；且挂载 `ctx.fs` 后，非内置技能目录的读取受当前 `FileSystem` 服务访问边界约束。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
