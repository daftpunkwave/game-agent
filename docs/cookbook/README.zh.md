# 实操手册

[English](README.md) | 中文

面向具体开发任务的扩展指南。每篇实操手册（cookbook）默认你已完成 `pnpm install` 并阅读过 [架构概览](../architecture.zh.md)。

## 手册目录

| 手册 | 任务 | 相关规范 |
|---|---|---|
| [新增工作区包](adding-a-package.zh.md) | 创建新的 `@game-agent/*` 工作区包、配置导出、同步 TypeScript 工程引用并通过边界与文档门禁 | [`packages/AGENTS.md`](../../packages/AGENTS.md)、[`scripts/README.zh.md`](../../scripts/README.zh.md) |
| [新增游戏传输适配器](adding-a-game-adapter.zh.md) | 为新的游戏模组（mod）或服务器协议实现 `TransportAdapter` 与三段式 `VisibilityPolicy` | [`@game-agent/contracts`](../../packages/protocol/contracts/README.zh.md)、[`@game-agent/gateway`](../../packages/protocol/gateway/README.zh.md) |
| [编写行为树](authoring-behavior-trees.zh.md) | 编写并校验 `game-agent.tree/v1` JSON 行为树（behavior tree），组合确定性规则、blackboard（黑板）状态、活动时段与有界决策节点 | [`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.zh.md)、[`examples/simulated-farm`](../../examples/simulated-farm/README.zh.md) |
| [新增工具](adding-a-tool.zh.md) | 通过 `defineTool` 与 `ctx.tools.register` 注册面向模型的工具（tool），或经由传输适配器暴露游戏动作 | [`@game-agent/tools`](../../packages/core/tools/README.zh.md) |
