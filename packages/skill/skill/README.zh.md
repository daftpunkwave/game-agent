---
description: "Agent 技能提供方注册表（ctx.skills），按优先级合并不同作用域的 SkillProvider 目录与运行时技能、缓存观测结果并渲染 <skill_content> 内容块。"
kind: "package-reference"
---

# `@game-agent/skill`

[English](README.md) | 中文

## 概述

`@game-agent/skill` 挂载技能（skill）seam 的 Service Definition `SkillRegistry`（`ctx.skills`）。具体提供方（`registerProvider`）与运行时技能（`register`）按全局或 agent（智能体）作用域分层写入（`@game-agent/scope`），更近的作用域层直接覆盖外层，同层重名按升序数值 `rank` 裁决（`RUNTIME_RANK = 250`、`BUNDLED_SKILL_RANK = 600`）。消费方通过 `list`/`snapshot` 获取排序摘要、通过 `get` 按需加载正文、通过 `renderSkillContent` 渲染负载，并可监听 `'skills/change'`。未挂载任何提供方或运行时技能时目录为空。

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

将 `SkillRegistry` 与至少一个提供方（如 `@game-agent/skill-filesystem`）一同挂载，或通过 `ctx.skills.register(...)` 注册运行时技能，再由 `@game-agent/tool-skill` 等消费方读取摘要与正文。

<a id="when-to-choose-it"></a>
### 何时选用

当你需要注册自定义 `SkillProvider` 实现、以编程方式注入运行时技能或消费 `ctx.skills` 目录时选用本包。若需扫描本地 Markdown 技能目录与监听文件变更，请一并挂载 [`@game-agent/skill-filesystem`](../skill-filesystem/README.zh.md)。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载（或调用 `ctx.plugin(SkillRegistry)`）；配置定义见 [`src/index.ts`](src/index.ts)：

```yaml
- id: skill
  name: '@game-agent/skill'
  config:
    collectCacheMaxEntries: 128
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `collectCacheMaxEntries` | `number` | `128` | `>= 1` 的整数；内存中保留的已完成 `(cwd, scopeChain, revision)` 目录缓存上限 |

核心导出约定：

- `SkillRegistry`（`ctx.skills`）：`registerProvider(create)`、`register(skill)`、`list(options?)`、`snapshot(options?)` 与 `get(name, options?)`。
- 校验与格式化：`isSkillName(name)`、`isModelInvocable(skill)`、`isUserInvocable(skill)`、`renderSkillContent(skill)`、`escapeText(value)` 与 `BUNDLED_SKILL_RANK`（`600`）。
- 错误与事件：`SkillError`（`SKILL_NOT_FOUND`、`SKILL_NOT_MODEL_INVOCABLE`、`SKILL_INVALID_DEFINITION`、`SKILL_READ_FAILED`）、kernel（插件内核）`'skills/change'`（`emit`）与 `MessageSourceMap['skill-invocation']`。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`SkillRegistry` 借助 `@game-agent/scope` 在 `ScopedLayers<SkillLayer>` 中存储提供方注册与运行时条目。在 `collectFresh` 阶段，它按全局层至调用 `scope` 祖先链的顺序合并，使最近作用域层完全覆盖外层重名项；同层内 `compareIndexedCandidates` 依次比较 `rank`、单调递增的 `providerOrder` 与 `localOrder`。仅当所有提供方均返回 `complete: true` 且期间 `revision` 未变更时，结果才写入 `collectCache`（受 `collectCacheMaxEntries` 限制）。`get()` 通过 `waitWithAbort` 将 `provider.get` 与 `options.signal` 竞态执行，利用 `validateDefinition` 校验加载结果，并在提供方返回名称不匹配时失效对应缓存条目。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SkillRegistry`（`ctx.skills`）、`Config`、`renderSkillContent`、`skills/change` 事件与分层解析 |
| [`src/error.ts`](src/error.ts) | `SKILL_ERROR_CODES`、`SkillErrorCode` 与 `SkillError` |
| [`locale/en.json`](locale/en.json) | 英文服务元数据 |
| [`locale/zh.json`](locale/zh.json) | 简体中文服务元数据 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/skill-filesystem`](../skill-filesystem/README.zh.md) — 带 Chokidar 文件监听的本地磁盘 `SkillProvider` 实现。
- [`@game-agent/tool-skill`](../tool-skill/README.zh.md) — 消费 `ctx.skills` 以注册 `skill` 工具、`<available_skills>` 目录及 `/<name>` 手势。
- [`@game-agent/scope`](../../core/scope/README.zh.md) — 用于隔离每个 agent 或预设技能的 `ScopedLayers` 与作用域链解析。
- [`@game-agent/error`](../../util/error/README.zh.md) — `SkillError` 继承的 `GameAgentError` 基类。

-----

<a id="model-experience"></a>
## 模型体验

间接通过 `@game-agent/tool-skill` 等消费方生效：消费方读取 `ctx.skills` 摘要，并使用 `renderSkillContent`（`<skill_content>`、`<skill_resources>` 与 `<skill_instructions>`）及 `SkillInvocationSource`（`kind: 'skill-invocation'`、`form: 'instructions'`）格式化后呈递给模型。

#### KV Cache 影响

`SkillRegistry` 自身不构造模型请求；它在内存中缓存已发现的目录并在变更时发送 `'skills/change'`，让消费方仅在解析摘要或完整性变化时才追加替换目录消息。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 与 [`src/error.ts`](src/error.ts) 源码核验的当前边界：

- `SkillRegistry` 本身不内置任何发现提供方；仅挂载本包而不挂载提供方插件或调用 `register()` 时，目录始终为空。
- 技能名称必须符合小写 kebab-case 语法（`^[a-z0-9]+(?:-[a-z0-9]+)*$`）；非法的运行时注册会抛出 `SKILL_INVALID_DEFINITION`，向 `get()` 传入非法名称会直接返回 `undefined`。
- 禁止注册名为 `'runtime'` 的提供方（抛出保留名错误）；同一作用域层内重复注册同名运行时技能会打印告警、保留首个胜出者并返回空释放函数。
- 当任一提供方在 `list()` 中抛错或返回 `complete: false` 时，`SkillCatalogSnapshot.complete` 为 `false` 且不写入 `collectCache`，后续每次查询都会重新发起发现。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
