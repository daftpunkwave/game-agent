# `@game-agent/cli`

English | [中文](README.zh.md)

`apps/cli` implements the `game-agent` command-line binary (`apps/cli/lib/main.js`). It serves two invocation styles from one entry point (`src/main.ts`): direct game-runtime subcommands (`tree`, `simulate`, `fleet`, `run`, `sim-server`, `attach`, `help`) and the `--profile` kernel launcher (`src/launcher.ts`).

## Summary

Use `game-agent` to validate or inspect `game-agent.tree/v1` behavior trees, run deterministic accelerated simulations against the built-in farm game, manage fleet profile and rollout documents, host a live agent over MCP, or boot an ordered kernel profile under `$GAME_AGENT_HOME/profiles`. Compile first with `pnpm build`, then run via `pnpm game-agent <args...>`.

## Table of Contents

- [Game subcommands](#game-subcommands)
- [Profile launcher mode](#profile-launcher-mode)
- [Exit codes and diagnostics](#exit-codes-and-diagnostics)
- [Source layout](#source-layout)

## Game subcommands

| Command | Purpose | Implementation |
|---|---|---|
| `game-agent tree validate <file...>` | Validate behavior tree JSON files and print node-path errors | [`src/commands/tree.ts`](src/commands/tree.ts) |
| `game-agent tree outline <file...>` | Print an indented node hierarchy with paths (`root/0/1`) | [`src/commands/tree.ts`](src/commands/tree.ts) |
| `game-agent simulate --tree <file> [options]` | Run one agent against `@game-agent/transport-simulated` on a manual clock | [`src/commands/simulate.ts`](src/commands/simulate.ts) |
| `game-agent fleet <action> --file <fleet.json> [options]` | Execute `list`, `create`, `release`, `pause`, `resume`, `takeover`, `handback`, `spending`, `publish`, or `rollout` atomically | [`src/commands/fleet.ts`](src/commands/fleet.ts) |
| `game-agent run --config <agent.json>` | Host one agent over MCP using `GameAgentHost` and an OpenAI-compatible model | [`src/commands/run.ts`](src/commands/run.ts) |
| `game-agent sim-server [options]` | Serve the simulated multi-account game over MCP on a loopback port; credentials from `GAME_AGENT_SIM_SERVICE_KEY` and optional `GAME_AGENT_SIM_CONTROL_KEY` | [`src/commands/sim-server.ts`](src/commands/sim-server.ts) |
| `game-agent attach [<url>] [options]` | Attach to a running `--profile host`: follow a session, send messages, answer approvals; runs `@game-agent/client-attach` as a child process | [`src/commands/attach.ts`](src/commands/attach.ts) |
| `game-agent help` | Print CLI usage summary | [`src/main.ts`](src/main.ts) |

Common `simulate` options include `--hours` (default `8`), `--step-minutes` (default `1`), `--upgrade-minutes` (default `30`), `--seed` (default `1`), `--category`, `--tag`, `--trace <out.jsonl>`, and `--json`. `sim-server` options are `--port` (default `18090`), `--rate` (game milliseconds per real millisecond, default `1`), `--accounts <file>`, `--data-dir <dir>`, and `--hidden-view`; see [`examples/simulated-game-server`](../../examples/simulated-game-server/README.md).

## Run configuration

- `game.headers` maps HTTP header names to `{ "env": "VAR", "prefix": "Bearer " }`; values come from environment variables and are never written to output or traces. A missing variable fails startup and names only the variable. These headers go to `game.url`, so use a trusted game-server URL.
- `game.resourceConsumingTools` lists action tools that may spend resources; every listed tool must be exposed by the game.
- `game.honorsIdempotencyKey` declares that the server deduplicates the key sent in MCP `_meta`; the adapter does not retry commands automatically.
- `game.maxPagesPerPoll` limits pages read in one event poll (default `10`); if more pages remain, the adapter wakes the runtime for another step.

## Profile launcher mode

When the first argument is one of `--profile`, `--from-default-profile`, `--patch`, `--dump-config`, `--dump-default-config`, `--dump-config-schema`, `-V`, or `--version`, `src/main.ts` delegates to `runLauncher` (`src/launcher.ts`) on demand.

```sh
pnpm game-agent --profile headless "summarize this workspace"
pnpm game-agent --profile custom --from-default-profile headless "run task"
pnpm game-agent --profile headless --patch ./extra.yml "run task"
pnpm game-agent --profile headless --dump-config
pnpm game-agent --profile headless --dump-default-config
pnpm game-agent --profile headless --dump-config-schema
```

Launcher flags must appear before inner app arguments: the first unrecognized token starts the inner `args` forwarded through `@game-agent/cmdline` (`ctx.cmdlineArgs`), so `game-agent --profile headless --help` prints the headless app's own help.

A profile lives under `$GAME_AGENT_HOME/profiles/<name>` with a `package.json` (`gameAgent.profile.bundles`) and a `game-agent.patch.yml` user overlay. Shipped profile templates defined in `@game-agent/app-boot` are `web`, `headless`, `host`, `sdk`, and `sdk-minimal`.

## Exit codes and diagnostics

- **Game subcommands**: `0` on success, `1` on `tree validate` failure, `2` on invalid usage or `GameAgentError` (`main.ts`).
- **Profile launcher**: `0` on success or `--help` / `--version`; `1` on argument errors (`parseGameAgentArgs`) or `StartupError`. On startup failures, `src/startup-diagnostics.ts` writes a detailed private diagnostic report (`0600`) under `$GAME_AGENT_HOME/logs/startup-*.log` and prints its path to `stderr`.

## Source layout

| Path | Responsibility |
|---|---|
| [`src/main.ts`](src/main.ts) | Entry dispatcher separating game subcommands from launcher flags |
| [`src/args.ts`](src/args.ts) | Commander parser for launcher flags and pass-through app args |
| [`src/launcher.ts`](src/launcher.ts) | On-demand router for `profile`, `dump-config`, and `dump-config-schema` |
| [`src/profile-boot.ts`](src/profile-boot.ts) | Profile initialization, patch stacking, `runProfile`, and bounded shutdown |
| [`src/dump-config.ts`](src/dump-config.ts) | Renders composed profile layers without evaluating `!!js` |
| [`src/dump-config-schema.ts`](src/dump-config-schema.ts) | Generates JSON Schema 2020-12 over composed plugin configs |
| [`src/process-shutdown.ts`](src/process-shutdown.ts) | Bounded signal-driven context disposal |
| [`src/startup-diagnostics.ts`](src/startup-diagnostics.ts) | Startup failure report persistence under `$GAME_AGENT_HOME/logs` |
| [`src/io.ts`](src/io.ts) | CLI error class, argument helpers, and JSON/stdout wrappers |
| [`src/commands/`](src/commands/tree.ts) | Implementations of `tree`, `simulate`, `fleet`, `run`, `sim-server`, and `attach` |
