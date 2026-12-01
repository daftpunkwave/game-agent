# Example: `simulated-game-server`

English | [中文](README.zh.md)

This example plays the simulated multi-account game served by `game-agent sim-server` with `game-agent run`, using a rule-only behavior tree and no model.

## Files

| File | Role |
|---|---|
| [`agent.json`](agent.json) | Agent `account-1`: endpoint `http://127.0.0.1:18090/accounts/account-1/mcp?key=...`, reserved tools `get_state`, `poll_events`, `command_status`, `quota`, `jitter`, and `trace` output |
| [`agent-2.json`](agent-2.json) | The same for `account-2` |
| [`tree.json`](tree.json) | One session every two minutes: raise a shield when a raid is coming, upgrade the farm when idle with at least 80 wood, otherwise gather wood |
| [`visibility.json`](visibility.json) | Whitelists the `clock`, `city`, `army`, and `threats` fields the tree reads, and the settlement, raid, and chat event fields |

## Run

The `?key=` value in the configs is a development key for a server that listens on loopback only; `game-agent run` configurations carry only a URL, so the credential travels in the query.

```sh
export GAME_AGENT_SIM_SERVICE_KEY=local-dev-service-key-0001
pnpm game-agent sim-server --port 18090 --rate 60
# in two other terminals
pnpm game-agent run --config examples/simulated-game-server/agent.json
pnpm game-agent run --config examples/simulated-game-server/agent-2.json
```

`--rate 60` runs one game hour per real minute; receipts report settle times on the shared clock, so the agents need no change. Traces are written to `traces/` next to the configs. Set `GAME_AGENT_SIM_CONTROL_KEY` as well to pause, step, or change the rate through `POST /control/clock`.
