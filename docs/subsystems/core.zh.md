# 核心编排子系统

[English](core.md) | 中文

`packages/core/` 承载两大支柱：面向游戏的 agent 运行时（[`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.zh.md) 与 [`@game-agent/decision`](../../packages/core/decision/README.zh.md)）以及面向通用 agent loop 的微内核插件组（`@game-agent/agent`、`@game-agent/agent-loop`、`@game-agent/tools`、`@game-agent/system-prompt`、`@game-agent/scope`）。

## 包含的包

| 包名 | 服务 / 入口 | 职责 |
|---|---|---|
| [`@game-agent/agent-runtime`](../../packages/core/agent-runtime/README.zh.md) | `AgentRuntime` | 串联 `TransportAdapter`、`IngressGateway`、`EgressGateway`、`EventInbox`、`IntentLedger`、`TreeRunner` 与 `DecisionEngine` 的单 agent 运行时（禁止直接 Node I/O） |
| [`@game-agent/decision`](../../packages/core/decision/README.zh.md) | `DecisionEngine`、`ModelAdapter` | 服务行为树 `decision` 叶子节点的单次有界决策引擎（见[有界决策子系统](decision.zh.md)） |
| [`@game-agent/agent`](../../packages/core/agent/README.zh.md) | `ctx.agents`（`AgentRegistry`） | 活跃 agent 句柄注册表、工厂委托、发起方作用域与 `agent/*` 生命周期事件 |
| [`@game-agent/agent-default-model`](../../packages/core/agent-default-model/README.zh.md) | `ctx.agentDefaultModel` | 当会话未显式指定模型时提供共享默认模型选择 |
| [`@game-agent/agent-loop`](../../packages/core/agent-loop/README.zh.md) | `ctx.agentLoop`（`AgentLoop`） | 具体的内核级 React-loop 驱动插件，协调会话、模型请求与工具调度 |
| [`@game-agent/scope`](../../packages/core/scope/README.zh.md) | `Scope`、`ScopedLayers` | 不透明作用域标识绑定与按作用域过滤的事件分发原语 |
| [`@game-agent/session`](../../packages/core/session/README.zh.md) | `ctx.sessions`（`SessionStore`） | 仅追加的事件溯源会话日志与派生 LLM 消息历史 |
| [`@game-agent/system-prompt`](../../packages/core/system-prompt/README.zh.md) | `ctx.systemPrompt` | 有序系统段落、动态上下文与工具 schema 组装注册表 |
| [`@game-agent/tools`](../../packages/core/tools/README.zh.md) | `ctx.tools`（`ToolsService`） | 工具注册（`defineTool`）、作用域 `allow`/`deny` 掩码、单调守护及原生/PTC 流水线调度 |
| [`@game-agent/tool-executor-native`](../../packages/core/tool-executor-native/README.zh.md) | `NativeToolExecutor` | 原生批量工具执行器，基于 `isConcurrencySafe` 进行并发分组 |
| [`@game-agent/tool-executor-ptc`](../../packages/core/tool-executor-ptc/README.zh.md) | `PtcExecutor` | 程序化工具调用（`run_code`）执行器，负责生成宿主绑定与 SDK 提示词 |

## 游戏运行时步进周期（`AgentRuntime.step`）

在无头游戏客户端模式（供 `game-agent simulate`、`game-agent run` 与 [`GameAgentHost`](../../packages/boot/app/README.zh.md) 使用）下，每次 `step()` 依次执行：

1. 若传输层提供 `poll` 则拉取增量事件，并通过 `queryCommand` 对超期或 `in-doubt`（状态存疑）意图执行对账。
2. 当启用 `observeEveryStep` 时刷新经裁剪的 `Observation` 并同步更新行为树黑板镜像。
3. 推进一步 `TreeRunner.tick()`，将动作经 `EgressGateway` 发出，计算定时器与活跃句柄的最早 `nextWakeAt` 并干净退出等待下次唤醒。
