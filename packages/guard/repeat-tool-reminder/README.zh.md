---
description: "按 agent 检测连续重复工具调用并在 tools/post-execute 决策中注入递增提醒的建议式守卫插件。"
kind: "package-reference"
---

# @game-agent/repeat-tool-reminder

[English](README.md) | 中文

## 概述

`@game-agent/repeat-tool-reminder` 按 `Agent` 检测连续发起的完全相同模型直发工具调用，并在 `tools/post-execute` 决策上注入递增提醒消息以打破死循环。当你需要温和提示模型调整策略、同时保留下游工具结果、拦截与替换行为而不强行中止执行时，应选用本插件。它仅对键序规范化后完全一致的模型直发调用计数，支持通配符过滤透明工具，并在 `agent/pre-step` 出现新用户输入时重置该 agent（智能体）的计数链。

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

将 `@game-agent/repeat-tool-reminder` 与 `@game-agent/agent-loop` 及 `@game-agent/tools` 一起挂载，即可在不拦截执行或改写工具返回值的前提下监测连续重复调用。

### 何时选用

当你需要以附加上下文方式提醒模型跳出重复循环、同时保留原始工具输出及后续 post-execute 策略时，选用 `@game-agent/repeat-tool-reminder`。若业务允许模型连续轮询同一只读工具且参数完全不变，则应跳过本插件或通过 `exclude` 排除对应工具。

### 最小配置

可在 profile 配置补丁（`game-agent.patch.yml`）中挂载或直接通过 `ctx.plugin(...)` 加载；非法配置会在插件加载阶段立即报错：

```yaml
- id: repeat-tool-reminder
  name: '@game-agent/repeat-tool-reminder'
  config:
    thresholds: [3, 5, 8]
    include: []
    exclude: []
    argumentsPreviewChars: 500
```

以下配置项由 [`src/index.ts`](src/index.ts) 中的 `Config` schema 与加载校验逻辑强制检查：

| 字段 | 类型 | 默认值 | 约束与语义 |
|---|---|---|---|
| `thresholds` | `number[]` | `[3, 5, 8]` | 非空且无重复的整数数组，每项须 `>= 2`；加载时按升序排列（`thresholds[0]` 触发温和提醒，后续阈值触发详情提醒） |
| `include` | `string[]` | `[]` | 支持 `*` 通配符的工具名白名单；为空时追踪全部工具 |
| `exclude` | `string[]` | `[]` | 支持 `*` 通配符的透明工具模式，匹配到的调用既不计数也不重置链 |
| `argumentsPreviewChars` | `number` | `500` | `>= 1` 的整数；仅限制详情提醒中回显参数的字符数（重复判定始终比对完整规范化字符串） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部机制 — 点击展开</summary>

本节说明插件如何维护按 agent 隔离的连续调用链并将提醒折叠到下游决策中；对外配置与行为约定见[使用本包](#use-this-package)。

### 设计思路

在 `tools/post-execute` 阶段，`observe` 会跳过缺少 `exec.agent` 的直调、嵌套子调用（`exec.parent !== undefined`）以及未进入 `include`/`exclude` 追踪范围的调用。对于被追踪的模型直发调用——包括在 `tools/pre-execute` 中被拒绝的调用——函数通过 `sortJsonValue` 对参数对象键递归排序并用 `JSON.stringify` 生成完整规范串，再与 `exec.name` 组成链路键存入 `WeakMap<Agent, Chain>`。连续次数命中阈值后，监听器等待 `next()` 返回，再将构造好的 `UserMessage`（`source: { kind: 'repeat-tool-reminder', form: 'notice', summary }`）前置拼入 `downstream.additionalContexts`，完整保留下游的 `kind`、`value` 与 `error`。当 `agent/pre-step` 出现 `source.kind === 'user'` 的消息时，对应 agent 的计数链会被清除。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `Config` schema 定义、加载校验、参数规范化与 `apply` 事件监听注册 |
| [`locale/en.json`](locale/en.json) | 英文插件元信息标题（`repeat-tool-reminder`） |
| [`locale/zh.json`](locale/zh.json) | 中文插件元信息标题 |
| [`tests/repeat-tool-reminder.spec.ts`](tests/repeat-tool-reminder.spec.ts) | 验证阈值递增、通配符过滤、嵌套/拒绝调用及配置校验失败的集成测试 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [guard/ 包分组](../README.zh.md) — 工具调用守卫包家族总览。
- [@game-agent/tool-call-timeout-policy](../timeout-policy/README.zh.md) — 在 `tools/execute` 上强制执行协作式 `timeoutMs` 超时截止。
- [@game-agent/tools](../../core/tools/README.zh.md) — `tools/post-execute` 决策钩子与 `additionalContexts` 契约。
- [@game-agent/agent-loop](../../core/agent-loop/README.zh.md) — `agent/pre-step` 轮次生命周期与用户插话处理。

-----

<a id="model-experience"></a>
## 模型体验

### `tools/post-execute` 提醒注入

#### 模型看到什么

达到首个阈值 `thresholds[0]` 时，模型会看到一条带 `source.kind: 'repeat-tool-reminder'`、`form: 'notice'` 的温和 `UserMessage`，提示其检查上一条结果并更换方法。达到后续阈值时，模型会看到列有 `- tool`、`- consecutive_calls` 与 `- arguments` 的详情提醒，其中参数在超出 `argumentsPreviewChars` 时截断并附加 `… (+N more chars)`。

#### Token 影响

连续调用未达 `thresholds[0]` 时增加 0 个 token；每次命中阈值追加一条 `UserMessage`（温和提醒约 40 个 token，详情提醒约 45 个 token 外加不超过 `argumentsPreviewChars` 字符的规范化参数）。

#### KV Cache 影响

提醒仅在命中阈值时通过 `additionalContexts` 追加到当前轮次消息末尾，前面的系统提示词、工具定义与历史对话前缀保持不变，KV Cache 仍可命中至该轮之前。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

基于当前源码与测试验证的限制如下：

- 仅识别连续完全相同的调用；若两个工具交替振荡（`A -> B -> A -> B`）或每次参数略有变化，单槽位 `Chain` 会被重置而不会触发提醒。
- 仅作为建议式通知存在，不检查 `isError` 也不阻断执行；允许固定参数重复轮询的工具需通过 `exclude` 显式排除。
- 参数规范化依赖 `sortJsonValue` 与 `JSON.stringify`，假设输入属于 JSON 值域，不支持 `bigint` 或循环引用对象。
- 计数链仅存储在内存 `WeakMap<Agent, Chain>` 中，进程重启并恢复会话后不会延续重启前的连续计数。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
