---
description: "面向模型的技能加载插件，注册 skill 工具、按摘要去重的 <available_skills> 会话目录以及 /<name> 用户手势展开。"
kind: "package-reference"
---

# `@game-agent/tool-skill`

[English](README.md) | 中文

## 概述

`@game-agent/tool-skill` 将 `ctx.skills` 接入 agent loop（智能体循环）：在 `ctx.tools` 注册 `skill` 工具，并挂载两个 `agent/pre-step` 监听器。第一个监听器识别直连用户输入（`source.kind === 'user'`）中的 `/<name>` 手势，将允许用户调用的技能展开为 `skill-invocation` `<skill_content>` 指令消息。第二个监听器仅在当前 agent（智能体）的 `skill` 工具归属本插件且可见技能集合或完整性变化时，才发布或更新按摘要去重的 `<available_skills>` 会话目录（`SkillCatalogSource`）。被 `excludedSkills` 排除或被 `ctx.tools` 屏蔽的技能在两条路径均不可见。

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

将 `tool-skill` 与 `@game-agent/agent`、`@game-agent/tools`、`@game-agent/skill` 及 `@game-agent/working-directory` 一同挂载，使 agent 能浏览可用技能摘要并按需加载完整说明。

<a id="when-to-choose-it"></a>
### 何时选用

当需要标准的模型侧 `skill` 加载工具与 `/<name>` 用户手势展开时选用本包。若仅需在宿主接口或命令面直接消费 `ctx.skills` 而不暴露给模型，只需依赖 `@game-agent/skill`。

<a id="minimal-configuration"></a>
### 最小配置

在 `game-agent.patch.yml` 中挂载；配置校验见 [`src/index.ts`](src/index.ts)：

```yaml
- id: tool-skill
  name: '@game-agent/tool-skill'
  config:
    catalogDescriptionMaxLength: 500
    excludedSkills: []
```

| 字段 | 类型 | 默认值 | 约束与说明 |
|---|---|---|---|
| `catalogDescriptionMaxLength` | `number` | `500` | `>= 3` 的整数；超长描述在空白规范化后以 `...` 截断 |
| `excludedSkills` | `string[]` | `[]` | 精确匹配的 kebab-case 技能名（`isSkillName`），从目录、`skill` 工具与 `/<name>` 隐藏 |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何实现上述行为；可观测的外部约定见[使用本包](#use-this-package)。

<a id="design-concept"></a>
### 设计思路

在 `src/index.ts` 中，`apply(ctx, config)` 通过 `defineTool` 注册带有严格 `output.schema`（`{ name, provider, resourceBase?, content }`）与 `renderSkillContent` 的 `skill` 工具。执行 `execute` 时，它解析 `ctx.workingDirectory.ensure(exec.agent, exec.signal)`，按 `exec.agent` 作用域查询摘要，校验 `excludedSkills` 与 `isModelInvocable`，再调用 `ctx.skills.get` 读取正文。两个 `agent/pre-step` 监听器的注册顺序保证先更新目录，再把用户手势展开的 `<skill_content>` 附在最靠近模型回复的位置。`catalogHistory` 扫描既有的 `skill-catalog` 事件并对 `entries` 与 `incomplete` 计算 SHA-256（`digestCatalogEntries`），当首次目录为空且完整时不发布消息，当可见表面摘要一致时跳过重复插入。

<a id="source-map"></a>
### 源码导览

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`、`inject`、`Config`、`SkillCatalogSource`、`skill` 工具、目录发布器与 `/<name>` 手势展开 |
| [`locale/en.json`](locale/en.json) | 英文工具与界面标签 |
| [`locale/zh.json`](locale/zh.json) | 简体中文工具与界面标签 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [`@game-agent/skill`](../skill/README.zh.md) — `SkillRegistry`（`ctx.skills`）、`renderSkillContent` 与 `SkillError`。
- [`@game-agent/skill-filesystem`](../skill-filesystem/README.zh.md) — 为 `tool-skill` 提供本地 Markdown 技能来源。
- [`@game-agent/working-directory`](../../session/working-directory/README.zh.md) — 为 `ctx.skills.snapshot` 与 `ctx.skills.get` 解析工作目录 `cwd`。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 作用域工具注册与可见性校验（`ctx.tools.get('skill', agent)`）。

-----

<a id="model-experience"></a>
## 模型体验

<a id="model-experience-skill-tool"></a>
### `skill` 工具、会话目录与手势注入

#### 模型看到什么

当工具可见（`ctx.tools.get('skill', agent) === skillTool`）时，模型会看到 `skill` 工具定义（字符串参数 `name`）、包含 `<available_skills>` 摘要列表（`- \`name\`: description`）的 `<system-reminder>` 消息，以及调用 `skill` 返回的 `<skill_content>` 或用户发送 `/<name>` 时注入的 `skill-invocation` 指令消息。

#### Token 影响

目录仅向模型暴露简短名称与受 `catalogDescriptionMaxLength`（默认 `500` 字符）限制的摘要，完整 `SKILL.md` 正文仅在模型调用 `skill` 或用户显式输入 `/<name>` 时按需加载；完整空目录不注入任何消息。

#### KV Cache 影响

`catalogHistory` 对目录条目与完整性标志计算 SHA-256 摘要，当可见目录未发生变化时不会重复注入，从而保持提示词前缀的 KV Cache 稳定，仅在可用技能或完整性真正变化时在当前步追加更新目录。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

经 [`src/index.ts`](src/index.ts) 源码核验的当前边界：

- `catalogDescriptionMaxLength` 必须为 `>= 3` 的整数，且 `excludedSkills` 中的每一项都必须符合 `isSkillName` 语法，否则插件加载期直接抛错。
- 若当前 agent 的 `skill` 工具被限制或被同名工具覆盖（`ctx.tools.get('skill', agent) !== skillTool`），会话目录会被省略或从当前步消息中剔除。
- `/<name>` 技能手势匹配（`SKILL_GESTURE`）仅扫描 `source.kind === 'user'` 消息的文本块；未知名称或 `userInvocable: false` 的标记会作为普通用户文本保留。
- 工具执行与 `agent/pre-step` 监听器均调用 `ctx.workingDirectory.ensure`，因此缺少有效工作目录的 agent 无法解析绑定目录的技能。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
