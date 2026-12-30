# 核心编排子系统

[English](core.md) | 中文

`packages/core/` 使用同一套 `AgentLoop` 驱动对话式 agent（智能体）与游戏 NPC。[`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.zh.md) 将每个 NPC 的 `Agent` 和 `Session` 与游戏连接和行为树（behavior tree）关联起来。[`@game-agent/decision`](../../packages/core/decision/README.zh.md) 组装每次模型请求并校验动作提案。

## 包含的包

| 包名 | 服务 / 入口 | 职责 |
|---|---|---|
| [`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.zh.md) | `AgentRuntime` | 串联 `TransportAdapter`、`IngressGateway`、`EgressGateway`、`EventInbox`、`IntentLedger`、`TreeRunner` 与 `DecisionEngine` 的单 agent 运行时（禁止直接 Node I/O） |
| [`@game-agent/decision`](../../packages/core/decision/README.zh.md) | `DecisionEngine`、`ModelAdapter` | 服务行为树 `decision` 叶子节点的单次有界决策引擎（见[有界决策子系统](decision.zh.md)） |
| [`@game-agent/agent`](../../packages/core/agent/README.zh.md) | `ctx.agents`（`AgentRegistry`） | 活跃 agent 句柄注册表、工厂委托、发起方作用域与 `agent/*` 生命周期事件 |
| [`@game-agent/agent-default-model`](../../packages/core/agent-default-model/README.zh.md) | `ctx.agentDefaultModel` | 当会话未显式指定模型时提供共享默认模型选择 |
| [`@game-agent/agent-loop`](../../packages/core/agent-loop/README.zh.md) | `ctx.agentLoop`（`AgentLoop`）、`ProposalHost`（`./proposals`） | 驱动会话、模型请求与工具调度。NPC 的决策轮次收集提案，交由游戏相关模块校验。 |
| [`@game-agent/scope`](../../packages/core/scope/README.zh.md) | `Scope`、`ScopedLayers` | 不透明作用域标识绑定与按作用域过滤的事件分发原语 |
| [`@game-agent/session`](../../packages/core/session/README.zh.md) | `ctx.sessions`（`SessionStore`） | 仅追加的事件溯源会话日志与派生 LLM 消息历史 |
| [`@game-agent/system-prompt`](../../packages/core/system-prompt/README.zh.md) | `ctx.systemPrompt` | 有序系统段落、动态上下文与工具 schema 组装注册表 |
| [`@game-agent/tools`](../../packages/core/tools/README.zh.md) | `ctx.tools`（`ToolsService`） | 工具注册（`defineTool`）、作用域 `allow`/`deny` 掩码、单调守护及原生/PTC 流水线调度 |
| [`@game-agent/tool-executor-native`](../../packages/core/tool-executor-native/README.zh.md) | `NativeToolExecutor` | 原生批量工具执行器，基于 `isConcurrencySafe` 进行并发分组 |
| [`@game-agent/tool-executor-ptc`](../../packages/core/tool-executor-ptc/README.zh.md) | `PtcExecutor` | 程序化工具调用（`run_code`）执行器，负责生成宿主绑定与 SDK 提示词 |

## 游戏运行时步进周期（`AgentRuntime.step`）

在无头游戏客户端模式（供 `game-agent simulate`、`game-agent run` 与 [`GameAgentHost`](../../packages/boot/app/README.zh.md) 使用）下，每次 `step()` 依次执行：

1. 若传输层提供 `poll` 则拉取增量事件。游戏支持查询时，通过 `queryCommand` 对超期意图执行对账。事件缺页会使当前事实失效，强制刷新观测并提前对账。查询失败后，后续步进仍可再次查询。
2. 默认情况下，任务准入与并发决策共享本次步进的裁剪后观测 `Observation`。更新黑板的 `<view>.<field>` 镜像时会清除已消失的字段。配置 `observeEveryStep: false` 后，决策按需读取观测。已取消或过时的读取不会覆盖较新的观测。
3. 推进 `TreeRunner`，返回行为树状态和可选的 `wakeAt`。规则动作经 `EgressGateway` 发送。配置了模型的 `decision` 叶子节点会在该 NPC 的 agent 上发起一个轮次，校验通过的提案经同一网关发送。
4. 启用[运行时检查点](../../packages/core/agent-runtime/README.zh.md)后，一并保存确定性的行为树进度、本地黑板值、可恢复证据和事件位置。每条指令在发送前另行写入。行为树身份一致时，首次步进前会恢复确定性的节点状态。进程内句柄不会序列化，而由账本保护。替换行为树时只丢弃不兼容的树进度。
