---
description: "结构化人工问答能力 seam（ctx.userQuestions），包含会话投影状态、限时前台等待与远程提交答复接口。"
kind: "package-reference"
---

# @game-agent/user-questions

[English](README.md) | 中文

## 概述

`@game-agent/user-questions` 提供 `UserQuestionService`（`ctx.userQuestions`），将模型提问工具（`@game-agent/tool-ask-user`）与宿主界面展示和收集人工回答的方式解耦。它为按作用域分发的 `user-questions/request` 瀑布流分配稳定的 `requestId`，使 Remote 重投时可以识别同一批问题；同时通过会话投影（`projection.ts`）追踪待答与已决问题、支持限时前台等待（`TimedQuestionWait`），可在 `Config.timeoutMs` 到点后自动回答无人应答的阻塞式提问，并借助 `./typert` 与 `./remote` 暴露远程回答入口。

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

当启用 `ask_user_question`（`@game-agent/tool-ask-user`）等人工澄清工具或需要在 Web/终端向用户弹出结构化选择题时，挂载 `@game-agent/user-questions`。界面插件可通过订阅 `user-questions/request` 或经 Typert 远程调用 `ctx.userQuestions.answer(...)` 回传答案。可能无人应答时（例如长期无人值守运行的 agent），设置 `timeoutMs`，让阻塞式提问到点结束而不是一直挂起。

### 最小配置

`@game-agent/user-questions` 默认导出 `UserQuestionService`；[`src/index.ts`](src/index.ts) 中 `Config` 的两个字段都可省略：

```yaml
- id: user-questions
  name: '@game-agent/user-questions'
  config:
    timeoutMs: 120000
    onTimeout: recommended
```

| 字段 | 默认值 | 用途 |
|---|---|---|
| `timeoutMs` | 无 | 阻塞式 `ask()` 的等待毫秒数；到点时中止应答方的 signal。限时提问沿用自己的等待。省略表示不限时 |
| `onTimeout` | `'skip'` | `'recommended'` 选标签以 `(Recommended)` 或 `（推荐）` 结尾的选项，`'first'` 选第一个，`'skip'` 空选择，`'fail'` 以 `ASK_TIMED_OUT` 失败。审批意图回答其拒绝标签；计划审查在去掉其批准标签后再按规则选择 |

自动回答带 `auto: 'timeout'`。`isRecommendedLabel`（`./types`）是共用的后缀判断。

`ask`、`askTimed` 与 `answer` 方法定义见 [`src/index.ts`](src/index.ts)，客户端安全的类型定义见 [`src/types.ts`](src/types.ts)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

待回答与已回答问题直接从持久化工具事件流折叠得出（`projection.ts` 中的 `foldUserQuestions`），从而使断线重连后的客户端无需额外表即可准确展示未完成提问。`ask` 与 `askTimed` 利用 `TimedQuestionWait` 和 `queuedReplies` 协同在途等待，同时通过 `@game-agent/scope` 确保 `user-questions/request` 仅派发给归属该 agent 的监听器。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | `UserQuestionService`（`ctx.userQuestions`）、`ask`/`askTimed`/`answer`、阻塞式提问的时限与远程方法 |
| [`src/auto-answer.ts`](src/auto-answer.ts) | `autoAnswer`：对到点的一批提问应用 `onTimeout` 规则 |
| [`src/projection.ts`](src/projection.ts) | `foldUserQuestions` 与 `userQuestionProjectionDefinition` 会话投影折叠 |
| [`src/timed-wait.ts`](src/timed-wait.ts) | `TimedQuestionWait` 界面接管前的前台等待状态管理 |
| [`src/types.ts`](src/types.ts) | 客户端安全的选项、答案、`isRecommendedLabel` 与 `user-questions/request` 类型（`./types`） |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`interaction/`](../README.zh.md) — 交互与问答包组概览。
- [`@game-agent/tool-ask-user`](../tool-ask-user/README.zh.md) — 消费 `ctx.userQuestions` 的模型工具包。
- [`@game-agent/session-projection`](../../session/session-projection/README.zh.md) — 维护待答与已决问题视图的投影注册表。

-----

<a id="model-experience"></a>
## 模型体验

间接产生影响；`ctx.userQuestions` 本身不新增提示词段落或工具，由消费方 `@game-agent/tool-ask-user` 将收集到的人工答复（`AskUserQuestionAnswer`）作为工具结果返回模型。

#### KV Cache 影响

本包仅在后台折叠投影状态，不改写系统提示词前缀，对 KV Cache 复用无影响。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

提问完成依赖于宿主监听器和会话投影组合：

- 不配 `timeoutMs` 时，无监听器处理 `user-questions/request` 会让阻塞式 `ask()` 抛出 `UserQuestionError`；转发方一直等不到客户端回答时则持续挂起。
- 持久化状态恢复依赖于会话日志与 `@game-agent/session-projection` 正常记录工具事件。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
