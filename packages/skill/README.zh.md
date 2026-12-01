---
description: "skill 包分组：分层技能注册表 seam（ctx.skills）、带文件监听的本地文件系统技能提供方与面向模型的 skill 加载工具。"
kind: "package-group"
---

# `skill/` — 技能发现与加载

[English](README.md) | 中文

## 概述

`skill` 分组将技能（skill）目录解析、本地文件系统发现与模型投递解耦。`@game-agent/skill` 拥有 `ctx.skills`（`SkillRegistry`），按作用域层级与优先级排名合并各提供方和运行时技能，并负责渲染规范的 `<skill_content>` 文本。`@game-agent/skill-filesystem` 基于项目、自定义、用户与内置技能根目录实现 `SkillProvider`，负责 YAML frontmatter 解析与目录变更监听。`@game-agent/tool-skill` 注册面向模型的 `skill` 工具，在 `agent/pre-step` 发布按摘要去重的 `<available_skills>` 目录，并展开用户的 `/<name>` 技能手势。

## 目录

- [包含的包](#packages)
- [相关文档](#related-documentation)
- [开发备注](#dev-note)

-----

<a id="packages"></a>
## 包含的包

将 `@game-agent/skill` 与 `@game-agent/skill-filesystem` 等提供方组合挂载，并在需要向模型暴露技能时挂载 `@game-agent/tool-skill`：

| 包目录 | 入口 / `ctx` 键 | 职责 |
|---|---|---|
| [`skill/`](skill/README.zh.md) | `ctx.skills`（`SkillRegistry`） | 作用域分层提供方注册表、优先级排序、目录缓存、`renderSkillContent` 与 `SkillError` |
| [`skill-filesystem/`](skill-filesystem/README.zh.md) | `skill-filesystem`（`FileSystemSkillProvider`） | 本地 Markdown 技能发现（`SKILL.md` 目录包与扁平 `.md`）、`ctx.fs` 读取与 Chokidar 监听 |
| [`tool-skill/`](tool-skill/README.zh.md) | `tool-skill` | 注册 `skill` 工具、注入 `<available_skills>` 会话目录及展开 `/<name>` 用户手势 |

<a id="related-documentation"></a>
## 相关文档

- [会话与上下文子系统](../../docs/subsystems/session.zh.md) — 轮次上下文、压缩与交互能力的跨包视图。
- [`@game-agent/tools`](../core/tools/README.zh.md) — 控制 `skill` 工具可见性的工具注册表与作用域限制规则。
- [`@game-agent/agent`](../core/agent/README.zh.md) — 驱动目录与手势注入的 `agent/pre-step` 钩子及 agent（智能体）作用域。
- [`@game-agent/fs`](../fs/fs/README.zh.md) — `skill-filesystem` 存在时优先使用的可选 `ctx.fs` 文件系统抽象。

<a id="dev-note"></a>
## 开发备注

无。
