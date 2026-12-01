# Examples (`examples/`)

English | [中文](README.zh.md)

The `examples/` directory provides runnable configurations, behavior trees, and visibility policies for learning and testing **game-agent**.

## Available examples

| Example | Purpose | Key files |
|---|---|---|
| [`simulated-farm/`](simulated-farm/README.md) | Deterministic behavior tree running against the in-process simulated farm game | `tree.json` |
| [`local-mcp-game/`](local-mcp-game/README.md) | Agent config, visibility policy, and behavior tree for a local MCP-enabled game | `agent.json`, `tree.json`, `visibility.json` |
| [`simulated-game-server/`](simulated-game-server/README.md) | Two rule-only agents playing the multi-account simulated game served by `game-agent sim-server` | `agent.json`, `agent-2.json`, `tree.json`, `visibility.json` |

## Prerequisites

Build the repository once before running examples with the CLI:

```sh
pnpm install
pnpm build
```
