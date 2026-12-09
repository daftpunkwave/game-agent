---
description: "接入正在运行的宿主的终端客户端：跟随一个会话、发送消息、回答宿主转来的审批与提问。"
kind: "package-library"
---

# @game-agent/client-attach

[English](README.md) | 中文

## 概述

`@game-agent/client-attach` 是 `game-agent attach` 背后的客户端。它连到一个已经在运行 `game-agent --profile host` 的宿主，逐行跟随一个会话，把用户输入的每一行作为消息发出，并让用户回答宿主转来的审批与提问。它是第一个 Node 客户端包（`gameAgent.client.platform: "node"`）：自带 `game-agent-attach` 命令，由 CLI 作为子进程运行；它不运行模型，也不启动宿主。断开后宿主与会话照常运行。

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

想查看或引导一个在宿主上长期运行的 agent（例如长期运行的游戏 agent），并在终端里回答它的审批时，使用 `game-agent attach`。用 `--json` 把同样的事件交给脚本：共有的事件类型与 `game-agent --profile headless --json` 一致；字段及 attach 专有事件见[运行事件 JSON 参考](../../../docs/subsystems/run-events.zh.md)。如果需要由程序自己启动并持有 agent 进程，请改用 SDK 客户端。

### 入口点

宿主接入地址依次取自第一个参数、`GAME_AGENT_ATTACH_URL`，以及宿主写出的接入文件（`$GAME_AGENT_HOME/attach/<profile>.url`，profile 默认为 `host`）：

```sh
game-agent attach --last                     # follow the newest eligible session
game-agent attach --list --json              # list sessions for a script
echo "check the spawn config" | game-agent attach --new --exit-on-idle --json
```

`--last` 只考虑非 subagent 会话，并按 `updatedAt` 从新到旧排序，选择第一个非空、Agent 可用且格式为当前版本的会话；没有符合条件的会话时，可改用 `--session <id>` 或 `--new`。文本形式的 `--list` 会标出需要迁移、没有可用 Agent 或为空的会话，并在存在时显示投影标题；`--list --json` 返回完整摘要。输入的一行文字会作为消息发送，或执行命令：`/steer <text>`、`/cancel`、对待决审批使用 `y <ref>` 与 `n <ref>`（单独输入 `y` 或 `n` 会回答最早的待决审批）、对待决提问使用 `a <ref> <answer>`、`/pending` 与 `/detach`。仅当答案快捷键指向当前待决请求时才作为命令；否则整行会作为消息发送。退出码：0 正常结束，1 在 `--exit-on-idle` 下等待的 turn 未完成或客户端发生意外错误，2 用法错误，3 宿主不可达或令牌被拒，4 会话不存在或 `--last` 没有合适会话，5 断线超过 `--reconnect-timeout`（默认 60 秒）。程序可以用自己的输入输出流调用 [`src/index.ts`](src/index.ts) 的 `runAttach(args, io)`。

### 客户端 `agent` Context 适配器

Attach 会为所跟随的会话注册一个扩展 Context，并对其他会话返回 `undefined`。关于 `identity`、`resolve`、Context 所有权及组合多个来源的共用规则，见[Client agent Context 适配器契约](../../api/remote-gateway/README.zh.md#client-agent-context-adapter)。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现细节 — 点击展开</summary>

本节说明该包如何在内部实现上述行为；外部可用契约见[使用本包](#use-this-package)。

### 设计理念

客户端在 `/connect` 用启动令牌换取 API cookie，再把 `@game-agent/client-connection` 与 `@game-agent/api-remote-gateway/client` 组装起来。宿主会在 socket 关闭时作废这个 cookie，所以 Connection 的 `beforeConnect` 钩子在每次重连前重新换一次令牌；在钩子里得到 401 时，Connection 停在 `rejected` 状态，客户端以退出码 3 退出。跟随使用 `session/follow`，由可跨连接代重开的 `$stream` 管理：每一代以快照开头，事件按 `seq` 只交付一次，长时间断线留下的缺口用 `session/events` 往回补页（最多 1,000 条事件，超过则打印 `gap` 状态）。事件由 `@game-agent/session-run-events` 投影，与 headless 的 `--json` 事件流使用同一投影。

启用 `--exit-on-idle` 时，状态读取失败不会移除已经接收的提示词 ID；客户端会重试状态读取，而不重新发送消息。仅当跟随流覆盖采样状态的游标后，才将缺失提示词判定为失败；延迟的完成事件会在退出前交付。其他客户端移除队列项时，也会刷新缓存的待处理数量。排队与引导提示词会阻止空闲退出，但不唤醒执行器的上下文项不会。提示词 RPC 抛出的异常和返回的 `gateway/internal` 结果都表示接收状态不确定，需要对账，而不会覆盖持久完成结果。退出码取最后等待的 turn 的结果，而不汇总更早的 turn 结果；但已确认的提示词拒绝、已确认缺失的提交工作或输入处理失败会保持退出码 1，即使更晚的 turn 已完成。如果最终 turn 记录先于宿主在相同游标上报告空闲到达，退出检查前会先开始 turn 后的状态读取，并持续到空闲状态收敛，而不依赖下一条跟随事件。

每次收件箱变更都会刷新队列状态，包括其他客户端新插入的提示词。同一时刻仅有一次状态读取在途；读取期间发生变更时，会先补充一次新采样，再确认空闲。每次新读取都会启动独立的 `--reconnect-timeout` 截止计时，包括首次读取。同一跟随快照内的失败重试沿用该预算，成功响应则清除预算。被替换的读取在结算前仍受预算限制，随后替代读取获得完整的新截止时间。会话不存在或状态请求格式错误时以退出码 4 或 1 结束。读取未响应或不可用预算耗尽时以退出码 1 结束，而不会声称提示词接收已被拒绝；同一次不可用期间仅报告首次失败与截止计时耗尽。

`/detach` 会立即离开已经在执行的输入 RPC；无法执行的更早排队行会被明确报告，并返回退出码 1。如果前面的行已排队但处理器尚未开始，例如来自同一个 stdin 数据块，客户端会让该输入前缀按顺序处理，最多等待 `--reconnect-timeout`；宽限期耗尽时会报告未完成输入并以退出码 1 结束。断开客户端会取消状态和提示词调用、忽略迟到的输入结果，且开始退出后不等待不可取消的 RPC。显式断开的退出码 0 仅确认客户端已经退出，不确认在途请求已经交付。

跟随缺口会被明确报告。已认领的本地工作在观察到匹配的 turn 结束前仍未确认；更晚完成的其他客户端 turn 不能替代缺失的证明。开头记录被裁剪时，带编号的 `step/start` 或 `step/end` 可提供当前 turn 标识；同一连续 turn 中尚无标识的认领会晋升为该编号。更晚的 turn 开始或与旧证明不相容的带编号 step，会将该证明折叠为一个失败标志，而不会保留历史 turn 标识。如果空闲采样仍无法确认已提交工作，退出码 1 表示确认不完整，而非宿主拒绝。重放本地 turn 的结束记录，或让缺口后仍可见的排队工作随后完成，仍可保留正常完成结果。

审批与提问之所以能送达，是因为 attach 只为所跟随的会话注册了 `agent` Context 适配器；其他会话的请求解析不到 Context，交给别的客户端或宿主处理。客户端从不自行决定：请求一直待决，直到用户回答，或宿主撤回它（另一个客户端先回答了，或宿主的时限到点处理了）。当前宿主会发送稳定的审批与提问请求 ID，因此重新下发会沿用之前的终端 `ref`，回答端也能把审批审计事件与转发请求关联。旧版宿主若未提供审批请求 ID，则回退到工具调用字段匹配。断线不等于驳回请求；重连后宿主会重新下发请求。

### 源码映射

| 文件 | 职责 |
|---|---|
| [`src/bin.ts`](src/bin.ts) | `game-agent-attach` 命令：参数、Ctrl+C 处理、进程退出码 |
| [`src/index.ts`](src/index.ts) | `runAttach`：接入地址解析、会话选择、跟随循环、输入命令、空闲即退出 |
| [`src/args.ts`](src/args.ts) | `parseAttachArgs` 与 `ATTACH_USAGE` |
| [`src/connect.ts`](src/connect.ts) | `parseAccessUrl`、`redactToken`、令牌交换、带 `beforeConnect` 的 Connection 组装 |
| [`src/follow.ts`](src/follow.ts) | `followSession`：受管跟随、按 `seq` 去重、补齐缺口 |
| [`src/interactions.ts`](src/interactions.ts) | 客户端 `agent` 适配器、待决审批与提问、答案解析 |
| [`src/render.ts`](src/render.ts) | 运行事件与 attach 专有事件的 JSON 与文本输出 |
| [`src/errors.ts`](src/errors.ts) | `AttachError` 及其退出码 |

</details>

-----

<a id="further-exploration"></a>
## 延伸阅读

- [`client/`](../README.zh.md) — 分组概览，含 Node 客户端包的规范。
- [`@game-agent/host-app`](../../bundle/host-app/README.zh.md) — 本客户端接入的 `host` profile、它的接入文件，以及审批与提问的等待时限。
- [`@game-agent/session-run-events`](../../session/session-run-events/README.zh.md) — 与 `--profile headless --json` 共用的运行事件投影。
- [运行事件 JSON 参考](../../../docs/subsystems/run-events.zh.md) — 事件字段、上限与 attach 专有事件。
- [`@game-agent/client-connection`](../connection/README.zh.md) — Connection 循环及其 `beforeConnect` 钩子。

-----

<a id="model-experience"></a>
## 模型体验

无；因为 `@game-agent/client-attach` 运行在宿主之外，只发送用户输入的文字与给出的答案；模型看到什么由宿主的 profile 决定。

#### KV Cache 影响

除用户发送的消息外，本客户端不向模型上下文添加任何内容；这些消息以普通用户消息的形式到达模型。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

第一版在按行输入的终端里一次只处理一个会话：

- 不单独跟随 subagent 会话；它们的工具调用与结果显示在父会话里。
- 不流式显示助手的实时输出：文本在步骤提交时出现，因此被重试的尝试不会显示。
- 旧版宿主可能不会在转发审批时附带稳定请求标识；此时 attach 按工具名、调用 ID 与原因匹配，完全相同的待决请求可能发生冲突。
- `game-agent attach` 只接受位于宿主根路径的接入地址；由含路径前缀的 `--public-url` 广告的地址会被拒绝。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文 — 点击展开</summary>

无。

</details>
