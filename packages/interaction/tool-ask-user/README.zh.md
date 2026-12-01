---
description: "基于 ctx.userQuestions 注册面向模型的 ask_user_question 工具，支持阻塞（legacy）与超时续跑（timed）模式。"
kind: "package-reference"
---

# @game-agent/tool-ask-user

[English](README.md) | 中文

## 概述

`@game-agent/tool-ask-user` 通过 `inject = ['tools', 'userQuestions']` 将模型可调用工具 `ask_user_question` 注册到 [`ctx.userQuestions`](../user-questions/README.zh.md) 上。在 `legacy` 模式下工具会挂起等待人工界面答复；在 `timed` 模式（`src/timed.ts`）下则支持配置超时秒数（默认 `120` 秒，设为 `-1` 则永久等待），超时后返回跳过指引以便自主 agent 安全继续推进。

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

### 何时选择

当希望 agent（智能体）在执行过程中遇到歧义能够向人类运维人员提出结构化选择题时，启用 `@game-agent/tool-ask-user`。无人值守或长程运行推荐 `mode: timed`，严格要求人工确认的场景则选用 `mode: legacy`。

### 最小配置

`@game-agent/tool-ask-user` 在 [`src/index.ts`](src/index.ts) 中导出 `name`、`inject`、`Config` 与 `apply`：

```yaml
- id: tool-ask-user
  name: '@game-agent/tool-ask-user'
  config:
    mode: legacy
    timeout: 120
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `mode` | `'legacy'` | `'legacy'` 阻塞等待用户回答；`'timed'` 启用 `registerTimedAskUser` 超时续跑 |
| `timeout` | `120` | `'timed'` 模式下自动继续前等待的前台秒数（`-1` 表示不限时等待） |

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

`apply` 在插件挂载时依据 `config.mode` 向 `ctx.tools` 注册对应模式的 `ask_user_question` schema 与执行器。两种模式都统一将问答请求委派给 `ctx.userQuestions`，其中 `timed.ts` 额外处理前景限时等待并在超时时返回 `skippedAnswerGuidance` 引导模型自行决策。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件 `apply`（`name = 'tool-ask-user'`）、`Config` 与传统阻塞版 `ask_user_question` 工具 |
| [`src/timed.ts`](src/timed.ts) | 实现 `registerTimedAskUser` 与超时跳过指引 `skippedAnswerGuidance` |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 人机交互与审批能力包组概览。
- [`@game-agent/user-questions`](../user-questions/README.zh.md) — 底层 `ctx.userQuestions` 服务与 `user-questions/request` 瀑布流。
- [`@game-agent/tools`](../../core/tools/README.zh.md) — 注册并执行 `ask_user_question` 的工具服务。

-----

<a id="model-experience"></a>
## 模型体验

### `ask_user_question` 工具（`apply`）

#### 模型看到什么

模型在其可用工具列表中看到 `ask_user_question`（含结构化 `questions` 选项数组参数），并在工具结果中收到人工选中答案或超时跳过提示 `skippedAnswerGuidance`。

当 `ctx.userQuestions` 按 `onTimeout` 规则自动回答到点的阻塞式提问时，结果还带 `auto: "timeout"` 和一条 `message`，说明答案由部署规则选出、不是用户本人的选择、也绝不代表许可。

#### Token 影响

工具目录中固定增加约 150-220 token 的单一工具 schema 定义，以及对应工具调用轮次中的简明答案文本。

#### KV Cache 影响

由于所选模式对应的工具定义在挂载期内保持不变，工具列表前缀可稳定命中 KV Cache。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

提问工具的交互体验依赖于宿主侧问答监听器的存在：

- 必须存在监听 `ctx.userQuestions`（`user-questions/request`）的界面响应方，否则提问会直接失败、在限时等待后保持待答，或在 `ctx.userQuestions` 配置了 `timeoutMs` 时按服务的 `onTimeout` 规则结束。
- 在 `legacy` 与 `timed` 模式间切换需重新配置并重载插件条目。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
