# User Guides

English | [中文](README.zh.md)

This section covers day-to-day workflows for running **game-agent** from the compiled CLI (`pnpm game-agent <args...>` after `pnpm build`), without writing TypeScript. See the [CLI overview](../../apps/cli/README.md) for the source layout and the [examples directory](../../examples/README.md) for runnable starter files.

## Prerequisites

1. Install workspace dependencies and compile every package and `apps/cli`:

```sh
pnpm install
pnpm build
```

2. Verify your environment before connecting to a game server:

```sh
pnpm game-agent help
```

## Validating and inspecting behavior trees

Use `tree validate` to verify that a JSON file conforms to the `game-agent.tree/v1` schema and `tree outline` to inspect its execution hierarchy and node paths (`root/0/1`):

```sh
pnpm game-agent tree validate examples/simulated-farm/tree.json
pnpm game-agent tree outline examples/simulated-farm/tree.json
```

`tree validate` exits with code `1` if any file has structural or expression errors and prints each problem prefixed by its node path.

## Running deterministic simulations

Use `simulate` to run one agent against the built-in simulated farm (`@game-agent/transport-simulated`) on a manual clock (`ManualClock`, starting at `2026-01-01T00:00:00Z`) and a scripted placeholder model (`ScriptedModelAdapter`):

```sh
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

| Flag | Default | Purpose |
|---|---|---|
| `--tree <file>` | (required) | Path to a valid `game-agent.tree/v1` behavior tree JSON file |
| `--hours <n>` | `8` | Total simulated game hours |
| `--step-minutes <n>` | `1` | Manual clock step duration in simulated minutes (`> 0`) |
| `--upgrade-minutes <n>` | `30` | Simulated farm upgrade duration in minutes |
| `--seed <n>` | `1` | `SeededRng` seed for deterministic runs |
| `--trace <file>` | (none) | Optional JSON Lines output path (`JsonlTraceSink`) |
| `--category <list>` | (all) | Comma-separated `TraceCategory` filter for printed trace records |
| `--tag <list>` | (all) | Comma-separated tag filter for printed trace records |
| `--json` | `false` | Emit `{ summary, trace }` as structured JSON instead of text lines |

Because time (`ManualClock`), randomness (`SeededRng`), and ID generation (`SequentialIds`) are deterministic, identical flags and trees produce identical outcomes and trace records.

## Connecting to a local MCP game

Use `run --config <file>` to host one agent against a game or mod server exposing MCP over streamable HTTP, paired with an OpenAI-compatible model endpoint:

```sh
MODEL_API_KEY=... pnpm game-agent run --config examples/local-mcp-game/agent.json
```

| Config field | Required | Role |
|---|---|---|
| `agentId` | yes | Unique identifier for the running agent instance |
| `tree` | yes | Behavior tree JSON path resolved relative to the config file |
| `visibility` | yes | `VisibilityPolicy` JSON path resolved relative to the config file |
| `game.url` | yes | Streamable-HTTP MCP server endpoint URL |
| `game.snapshotTool` | yes | MCP tool name returning the raw game snapshot |
| `game.eventsTool` / `statusTool` | no | Optional MCP tool names for incremental events and status reconciliation |
| `game.callTimeoutMs` / `canPauseGameTime` | no | Tool call timeout (default `120000` ms) and pause capability (default `false`) |
| `model` | no | `{ baseUrl, model, apiKeyEnv }`; reads the API key exclusively from `process.env[apiKeyEnv]` |
| `gameRules` / `persona` | no | Game rule prompt text and agent persona string |
| `quota` / `jitter` | no | Daily quotas (default `{ dailyTotal: 1000 }`) and outbound delay window (default `300`-`2500` ms) |
| `trace` | no | Optional JSON Lines output path resolved relative to the config file |

Trace records stream to `stdout` (and to `trace` if configured). Press `Ctrl+C` (`SIGINT` or `SIGTERM`) for graceful shutdown and sink flushing. See [`examples/local-mcp-game`](../../examples/local-mcp-game/README.md) for ready-to-edit files.

## Managing agent fleets

Use `fleet <action> --file <fleet.json>` to manage agent pools, operator takeover leases, spending limits, versioned behavior tree templates, and rollouts atomically:

```sh
pnpm game-agent fleet create --file fleet.json --region na --server s1 --account acc-1 --template farm@1 --count 2 --daily-limit 50
pnpm game-agent fleet list --file fleet.json --status active
pnpm game-agent fleet publish --file fleet.json --tree examples/simulated-farm/tree.json
pnpm game-agent fleet rollout --file fleet.json --template simulated-farm --target-version 2 --percent 25
```

| Action | Required flags | Behavior |
|---|---|---|
| `list` | `--file` | Filter agents by `--region`, `--server`, `--status`, and optionally `--json` |
| `create` | `--file`, `--region`, `--server`, `--account`, `--template <id@v>` | Provision `--count` agents with optional `--name-prefix`, `--risk`, `--language`, `--active`, `--daily-limit`, `--total-limit` |
| `release` / `pause` / `resume` | `--file`, `--agents <ids>` | Release or toggle active state for comma-separated agent IDs |
| `takeover` / `handback` | `--file`, `--agent <id>` | Acquire or release an operator takeover lease for one agent |
| `spending` | `--file`, `--agents <ids>` | Adjust `--daily-limit` and/or `--total-limit` |
| `publish` | `--file`, `--tree <file>` | Publish a validated tree file as an immutable template version |
| `rollout` | `--file`, `--template <id>`, `--pinned` or `--target-version <v> --percent <n>` | Pin or stage a percentage rollout across agents using that template |

Every mutating command writes an operator audit entry (defaulting `--operator` to the OS username) and saves `<fleet.json>` atomically.

## Booting and inspecting kernel profiles

Pass launcher flags (`--profile`, `--from-default-profile`, `--patch`, `--dump-config`, `--dump-default-config`, `--dump-config-schema`, `--version`) as the **first** CLI argument to run an ordered kernel profile stored under `$GAME_AGENT_HOME/profiles/<name>`:

```sh
pnpm game-agent --profile headless "inspect workspace"
pnpm game-agent --profile custom --from-default-profile headless "run task"
pnpm game-agent --profile headless --dump-config
pnpm game-agent --profile headless --dump-default-config
pnpm game-agent --profile headless --dump-config-schema
```

Any token after the launcher flags is forwarded untouched to `@game-agent/cmdline` (`ctx.cmdlineArgs`). When a profile fails to boot, the launcher persists a private (`0600`) startup report under `$GAME_AGENT_HOME/logs/startup-*.log` and prints its path to `stderr`.
