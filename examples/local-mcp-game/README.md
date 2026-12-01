# Example: `local-mcp-game`

English | [中文](README.zh.md)

This example shows how to configure `game-agent run` for a local game or bridge that exposes an MCP streamable-HTTP endpoint.

## Files

| File | Role |
|---|---|
| [`agent.json`](agent.json) | Agent identity, MCP endpoint settings (`url`, `snapshotTool`, `canPauseGameTime`), model endpoint (`baseUrl`, `model`, `apiKeyEnv`), `gameRules`, `persona`, `quota`, `jitter`, and `trace` output path |
| [`tree.json`](tree.json) | Behavior tree combining a 20-minute chore cooldown (`water_crops`, `harvest_crops`) with a fallback `decision` node |
| [`visibility.json`](visibility.json) | Three-stage visibility policy whitelisting `text.content` and setting budget caps (`maxStringLength: 6000`, `maxArrayItems: 50`, `maxFieldsPerView: 50`) |

## Run

1. Edit [`agent.json`](agent.json) with your MCP server URL, `snapshotTool`, model `baseUrl`, and `model` id, and adapt [`tree.json`](tree.json) action/tool names to match your game's MCP tool catalog.
2. Export the API key variable named by `apiKeyEnv` (default `MODEL_API_KEY`) and start the agent:

```sh
MODEL_API_KEY=... pnpm game-agent run --config examples/local-mcp-game/agent.json
```
