# Example: `simulated-game-server`

English | [中文](README.zh.md)

This example plays the simulated multi-account game served by `game-agent sim-server` with `game-agent run`, using a rule-only behavior tree and no model.

## Files

| File | Role |
|---|---|
| [`agent.json`](agent.json) | Agent `account-1`: MCP endpoint, service credential from `GAME_AGENT_SIM_SERVICE_KEY`, resource-consuming tools, quota, jitter, and trace output |
| [`agent-2.json`](agent-2.json) | The same for `account-2` |
| [`tree.json`](tree.json) | One session every two minutes: raise a shield when a raid is coming, upgrade the farm when idle with at least 80 wood, otherwise gather wood |
| [`visibility.json`](visibility.json) | Whitelists the `clock`, `city`, `army`, and `threats` fields the tree reads, and the settlement, raid, and chat event fields |
| [`.gitignore`](.gitignore) | Tracks only the files in this table and keeps everything else in the directory local |

## Run

The server credential comes from `GAME_AGENT_SIM_SERVICE_KEY` and is sent as an `Authorization: Bearer` header. The config stores only the environment variable name.

```sh
export GAME_AGENT_SIM_SERVICE_KEY=local-dev-service-key-0001
pnpm game-agent sim-server --port 18090 --rate 60
# in two other terminals
pnpm game-agent run --config examples/simulated-game-server/agent.json
pnpm game-agent run --config examples/simulated-game-server/agent-2.json
```

`--rate 60` runs one game hour per real minute; receipts report settle times on the shared clock, so the agents need no change. Traces are written to `traces/` next to the configs. Set `GAME_AGENT_SIM_CONTROL_KEY` as well to pause, step, or change the rate through `POST /control/clock`.

## Local files

The directory's own [`.gitignore`](.gitignore) ignores every file except the ones listed in the Files table above. Local experiments placed here, such as model bridges, Web profile overlays, source patches, and traces, stay out of Git without changes to the root `.gitignore`. To share a new file, add a `!<name>` exception to [`.gitignore`](.gitignore) and a row to the Files table in both language versions.
