# Cookbooks

English | [中文](README.zh.md)

Task-focused recipes for extending **game-agent**. Each guide assumes you have installed dependencies with `pnpm install` and read [the architecture overview](../architecture.md).

## Guides

| Guide | Task | Related standard |
|---|---|---|
| [Adding a package](adding-a-package.md) | Create a new `@game-agent/*` workspace package, wire exports, sync TypeScript project references, and pass boundary/documentation gates | [`packages/AGENTS.md`](../../packages/AGENTS.md), [`scripts/README.md`](../../scripts/README.md) |
| [Adding a game adapter](adding-a-game-adapter.md) | Implement `TransportAdapter` and a three-stage `VisibilityPolicy` for a new game mod or server protocol | [`@game-agent/contracts`](../../packages/protocol/contracts/README.md), [`@game-agent/gateway`](../../packages/protocol/gateway/README.md) |
| [Authoring behavior trees](authoring-behavior-trees.md) | Write and validate `game-agent.tree/v1` JSON trees mixing deterministic rules, blackboard state, schedules, and bounded `decision` nodes | [`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.md), [`examples/simulated-farm`](../../examples/simulated-farm/README.md) |
| [Adding a tool](adding-a-tool.md) | Register a model-facing tool with `defineTool` and `ctx.tools.register`, or expose a game action through a transport adapter | [`@game-agent/tools`](../../packages/core/tools/README.md) |
