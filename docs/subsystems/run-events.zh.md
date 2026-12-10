# 运行事件 JSON 参考

[English](run-events.md) | 中文

`game-agent --profile headless --json` 与 `game-agent attach --json` 均逐行写出一个 JSON 对象。两者共用运行事件投影；每个命令也会附加自己的生命周期事件。

## 兼容性

事件不携带词汇版本标记。兼容性依赖增量扩展：现有事件类型与字段保持原意，可以新增事件类型和可选字段，消费方应忽略未知类型与字段。

## 事件目录

| 事件 | 事件流 | 字段与含义 |
|---|---|---|
| `session` | 两者 | `sessionId` 标识会话；`cwd` 是工作目录。若宿主没有提供 `cwd`，attach 会省略该字段。 |
| `final` | Headless | `sessionId`、终止 turn 的原因 `reason`（无终止原因时为 `null`）以及无损的 `text`。此事件不受运行事件字节上限约束。 |
| `status:turn_start` | 两者 | `turn` 是数字类型的 turn 序号。 |
| `status:step_start` | 两者 | `turn` 与 `step` 是数字类型的位置。 |
| `status:step_end` | 两者 | `turn`、`step` 与可选的 `usage`；用量包含 `inputTokens`、`outputTokens`，以及可选的 `totalTokens`、`cacheReadTokens`、`cacheWriteTokens` 和 `reasoningTokens`。 |
| `status:turn_end` | 两者 | `turn` 为数字；`reason` 是含有 `kind` 的对象，用于标识结束类型，例如 `completed`、`error`、`blocked` 或 `aborted`。 |
| `thinking` | 两者 | `text` 是已提交的助手推理内容。 |
| `text` | 两者 | `text` 是已提交的助手文本。 |
| `tool_call` | 两者 | `callId`、`tool` 与 `input` 描述工具调用。合法的参数 JSON 会被解析；无效 JSON 保留为字符串。 |
| `tool_result` | 两者 | `callId`、`status`（`completed` 或 `error`）、结果文本 `result`，以及可选的结构化 `error`。 |
| `approval` 审计事件 | 两者 | `state: "asked"` 携带 `id`、`tool`、可选的 `callId` 与可选的 `reason`；`state: "decided"` 携带相同的 `id` 与 `outcome`（`allowed-once`、`rejected`、`cancelled` 或 `unavailable`）。 |
| `approval` 交互事件 | 正在回答的 attach | 宿主提供时含 `requestId`，还有终端 `ref`、`tool`、可选的 `callId` 与 `reason`，以及 `state`（`pending`、`answered`、`withdrawn` 或 `interrupted`）；`answered` 可带 `outcome`（`allowed-once` 或 `rejected`）。 |
| `status:attached` / `status:reconnected` | Attach | `cursor` 是初始快照所覆盖的事件序号。 |
| `status:reconnecting` | Attach | 表示跟随连接已丢失，客户端正在重连。 |
| `status:gap` | Attach | `afterSeq` 与 `beforeSeq` 界定重连后无法恢复的事件范围。 |
| `user` | Attach | `text` 是在跟随会话中观察到的用户消息。 |
| `question` | 正在回答的 attach | 可选的 `requestId`、终端 `ref`、`questions` 与 `state`（`pending`、`answered`、`withdrawn` 或 `interrupted`）。每个问题含 `id`、`question`、`options` 与 `multiSelect`。 |
| `error` | 两者 | `message` 描述运行或 attach 错误。 |

正在回答的 attach 客户端按 `requestId` 将审批请求与审计事件配对，只输出一组交互事件，避免重复显示审计事件与待决审批。对于转发审批时不提供请求 ID 的旧版宿主，attach 在有调用信息时回退到工具调用身份匹配。观察客户端（`--no-answer`）会收到审计 `asked` 与 `decided` 事件。

## 有界 JSON 行

共用运行事件与 attach JSON 事件会把每个字符串和对象键限制为 8 KiB，并把包含末尾换行符的序列化行限制为 32 KiB。负载发生截断时会带上 `truncated: true`；若 JSON 行仍超过上限，会先丢弃结构化字段，再丢弃标量字段。`final` 事件保持无损且不设字节上限。

## 相关指南

- [接入运行中的宿主](../user/README.zh.md) — 选择会话、回答请求与 attach 退出码。
- [`@game-agent/session-run-events`](../../packages/session/session-run-events/README.zh.md) — 共用的事件投影包。
- [`@game-agent/headless`](../../packages/bundle/headless/README.zh.md) — 单次 headless JSON 事件流。
