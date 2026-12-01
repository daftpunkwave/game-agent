# Example: `simulated-farm`

English | [中文](README.zh.md)

This example provides a `game-agent.tree/v1` behavior tree ([`tree.json`](tree.json)) designed for the built-in deterministic farm game (`@game-agent/transport-simulated`).

## What the tree demonstrates

- **`schedule` active windows**: restricts activity to `07:00-12:00` and `18:00-23:30` at UTC+8 (`utcOffsetMinutes: 480`).
- **Rule-first priority (`selector`)**: upgrades the farm automatically when `!city.upgrading` and `city.wood >= city.upgradeCost`, gathers wood under a 20-minute `cooldown`, and falls back to an hourly `decision` AI node offering `["gather", "say"]`.

## Run

```sh
pnpm game-agent tree validate examples/simulated-farm/tree.json
pnpm game-agent tree outline examples/simulated-farm/tree.json
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

`simulate` uses a deterministic `ManualClock`, `SeededRng`, and `ScriptedModelAdapter` placeholder policy, so runs are reproducible for any fixed tree and `--seed`.
