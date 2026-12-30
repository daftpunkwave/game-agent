# 子系统参考

[English](README.md) | 中文

**game-agent** 12 个核心子系统的架构与实现参考文档。每篇文档汇总职责边界、公开约定、关键不变量与故障语义，并链接到 [`packages/README.zh.md`](../../packages/README.zh.md) 下对应的具体工作区包。会话页面链接到[运行事件 JSON 参考](run-events.zh.md)。

## 子系统总览

| 子系统 | 覆盖范围与主要包分组 | 关注焦点 |
|---|---|---|
| [协议网关](protocol.zh.md) | `protocol`（`contracts`、`gateway`、`inbox`、`intent-ledger`） | 单一出/入口网关、三段式可见性裁剪、非可信文本标记、配额与意图账本生命周期 |
| [行为树](behavior-tree.zh.md) | `behavior`（`behavior-tree`） | `game-agent.tree/v1` schema、`TreeRunner`、`ConditionRegistry`、每日活动时段与路径编辑 |
| [有界决策](decision.zh.md) | `core/decision` | 单次有界模型决策、`BASE_RULES`、工具白名单校验与前缀缓存友好提示词 |
| [传输适配](transport.zh.md) | `transport`（`transport-mcp`、`transport-simulated`） | 基于 streamable-HTTP MCP 与确定性模拟器的 `TransportAdapter` 端口实现 |
| [集群管理](fleet.zh.md) | `fleet` | 批量 agent（智能体）档案、不可变模板版本、FNV-1a 灰度发布、接管租约与原子持久化 |
| [遥测与追踪](telemetry.zh.md) | `telemetry`（`trace`、`otel`）、`session/session-telemetry*` | 结构化 `TraceRecord` 接收器、过滤回放与隔离的 OTLP 导出通道 |
| [微内核](kernel.zh.md) | `kernel`（`kernel`、`kit`、`schema`、`group`、`loader`、`include`、`hmr`、`timer`、`logger-console`） | 响应式 `Context`、插件 fiber、`effect` 清理、强类型事件与 YAML/schema 加载 |
| [核心编排](core.zh.md) | `core`（`agent-runtime`、`agent`、`agent-loop`、`scope`、`system-prompt`、`tools`、`tool-executor-*`、`session`） | 通用 agent loop（智能体循环）、NPC 会话与提案轮次、工具执行、系统提示词组装与作用域隔离 |
| [会话与上下文](session.zh.md) | `session`、`session-query`、`compaction`、`context`、`preset`、`skill`、`goal`、`schedule`、`todo`、`interaction`、`feedback`、`attachment` | 事件溯源会话、分版本 JSONL/SQLite 格式、投影缓存、查询、压缩、技能、目标与审批交互 |
| [模型接入](llm.zh.md) | `llm`、`credentials`、`guard` | `ModelAdapter`、OpenAI 兼容与 Anthropic Messages 客户端、认证、重试与用量计量 |
| [执行与沙箱](execution-and-sandbox.zh.md) | `fs`、`shell`、`subprocess`、`sandbox`、`terminal`、`ptc-runtime`、`spill`、`workspace`、`native`、`jobs`、`subagent`、`mcp`、`workflow`、`web`、`deliverables`、`util` | 本地与操作系统级沙箱文件/shell 执行、PTC 运行时、spill 落盘、后台任务、子智能体与 MCP/网页/工作流/交付物工具 |
| [API、SDK 与引导](api-and-sdk.zh.md) | `api`、`sdk`、`typert`、`host`、`client`、`boot`、`bundle`、`settings`、`storage`、`identity`、`experimental`、`test-support` | 控制器服务、Typert RPC 远程方法、JSON-RPC 服务端、Web 宿主、浏览器/终端客户端、profile 启动、组合包与实验性宿主插件 |
