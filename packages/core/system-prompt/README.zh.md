---
description: "系统提示词组装插件（@game-agent/system-prompt）：管理有序提示词段落、严格变量插值、动态运行时上下文快照与工具顺序。"
kind: "package-reference"
---

# @game-agent/system-prompt

[English](README.md) | 中文

## 概述

`@game-agent/system-prompt` 提供 `ctx.systemPrompt`（`SystemPrompt`），作为作用域分层注册表在每次模型步进前组装有序系统提示词段落、动态运行时上下文快照、严格 `{{variable}}` 模板与有序工具 schema。各插件通过 `@game-agent/scope` 按作用域注册段落（`section()`）、上下文（`context()`）、变量（`variable()`）与工具提供方（`tools()`），而部署配置可设置 `personaPrefix`、`personaSuffix`、`toolOrder`、`includeRuntimeIdentity` 与 `includeRuntimeContext`。任何微内核 agent 组合均应挂载本包。缺失变量或重复 `complete` 段落会显式失败，绝不静默丢弃内容。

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

随 `@game-agent/session-projection` 一并挂载一次 `@game-agent/system-prompt`，使 `@game-agent/tools`、`@game-agent/agent-loop` 与能力插件能够注册提示词段落及运行时上下文。

### 适用场景

在所有需要模块化、作用域分层系统提示词、集中式段落排序（`getSectionOrder()`、`getContextOrder()`）以及持久化系统提交追踪（`system/message` 更新）的微内核 agent loop 中均选用 `@game-agent/system-prompt`。

### 最小配置

在 Kernel YAML 中挂载 `@game-agent/system-prompt`，可按需配置身份前缀、人格设定、运行时上下文开关与工具顺序：

```yaml
- id: system-prompt
  name: '@game-agent/system-prompt'
  config:
    includeRuntimeIdentity: true
    includeRuntimeContext: true
    personaPrefix: ''
    personaSuffix: ''
```

| 字段 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `includeRuntimeIdentity` | `boolean` | `true` | 在 `RUNTIME_IDENTITY` 位置注册 `rig:identity`（`'You are an AI agent powered by game-agent.'`） |
| `includeRuntimeContext` | `boolean` | `true` | 设为 `false` 时在全局作用域抑制可选的 `context()` 快照 |
| `personaPrefix` | `string` | `''` | 注册为 `deployment:persona-prefix`（`PERSONA_PREFIX_SECTION`）的模板 |
| `personaSuffix` | `string` | `''` | 注册为 `deployment:persona-suffix`（`PERSONA_SUFFIX_SECTION`）的模板 |
| `toolOrder` | `string[]` | `undefined` | 显式指定工具名称顺序；若提供则必须包含且仅包含一次 `'<unlisted-tools>'`（`TOOL_ORDER_REST`） |

`SystemPrompt`、`Config`、`PromptSectionOrderName` 与 `system-prompt/*` 事件见 [`src/index.ts`](src/index.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节 — 点击展开</summary>

本节说明作用域分层、瀑布流组装与持久化提交跟踪机制；配置方式见[使用本包](#use-this-package)。

### 设计概念

`SystemPrompt`（`inject = ['sessionProjections']`）使用 `ScopedLayers`（`PromptLayer`）存储注册项，子作用域可继承祖先段落、上下文、变量与抑制器并按名称就近遮蔽。调用 `assemble(context)` 时，服务汇总可见贡献，执行作用域过滤的 `system-prompt/assemble` 瀑布流，在存在 `complete` 段落时独占还原该段落，对照已知工具名校验 `toolOrder`，并对 `[a-z][a-z0-9_]*` 形式的 `{{variable}}` 引用执行严格插值（`renderPrompt()`）。`assembleSystemAdmission()` 将当前渲染段落与会话日志中的 `sectionAdmissionsDefinition`（`sectionAdmissions`）投影比对，使 `PromptAssembly.systemUpdates()` 仅产出维持日志一致性所需的首次提交、替换或退场 `system/message` 写入。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `SystemPrompt`（`ctx.systemPrompt`）、`Config`、`SECTION_ORDERS`、`CONTEXT_ORDERS` 与 `assemble()` |
| [`src/admission.ts`](src/admission.ts) | 计算差异化 `SystemUpdate` 写入的 `assembleSystemAdmission()` 与 `assertDistinctSections()` |
| [`src/projection.ts`](src/projection.ts) | 从会话日志折叠已提交 `system/message` 状态的 `sectionAdmissionsDefinition` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`packages/core/`](../README.zh.md) — 运行时与循环包分组总览。
- [`@game-agent/agent-loop`](../agent-loop/README.zh.md) — 在每次模型请求前调用 `systemPrompt.assemble()` 并提交 `systemUpdates`。
- [`@game-agent/tools`](../tools/README.zh.md) — 通过 `ctx.systemPrompt.tools()` 注册工具 schema 提供方。
- [`@game-agent/persona`](../../preset/persona/README.zh.md) — 覆盖 `deployment:persona-prefix` 与 `deployment:persona-suffix` 的预设插件。

-----

<a id="model-experience"></a>
## 模型体验

### `renderPrompt()`、`renderContextSnapshot()` 与 `systemUpdates()`

#### 模型看到什么

模型看到按 `SECTION_ORDERS`（从 `RUNTIME_IDENTITY` 到 `DEPLOYMENT_PERSONA_SUFFIX`）排列并完成插值的 `system/message` 段落、有序的 `ToolSchema[]` 定义（按 `compareCodeUnits` 字典序或 `toolOrder`），以及作为用户角色消息注入的动态运行时上下文快照（`WORKING_DIRECTORY`、`SANDBOX_POLICY` 等）。

#### Token 影响

非空段落与活跃运行时上下文快照按自身长度占用系统与用户消息 token；`systemUpdates()` 在后续步中避免重复发送未变更段落，仅在段落修改或卸载时追加变更或退场提示。

#### KV Cache 影响

将稳定指令保留在 `PromptSection`（按 `SECTION_ORDERS` 排序）而将易变环境状态放入 `PromptContext`，可在多轮对话间最大化保留 `system/message` KV Cache 前缀，直至发生段落修改、退场或启用 `complete`。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与延期工作

当前限制确保确定性组装与严格变量解析：

- **严格 `{{variable}}` 插值**：除显式设置 `interpolate: false` 外，任何未定义、未知或格式错误的 `{{...}}` 占位符都会导致组装失败，而非保留原始花括号。
- **`toolOrder` 必须包含 `<unlisted-tools>`**：配置 `Config.toolOrder` 时若缺少 `TOOL_ORDER_REST`（`'<unlisted-tools>'`）、存在重复名称或包含未注册工具，会在启动或组装时报错。
- **同一作用域最多允许一个 `complete` 段落**：若同一可见作用域链内同时存在多个 `complete: true` 段落，`assemble()` 将失败。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>面向维护者的工作上下文 — 点击展开</summary>

无。

</details>
