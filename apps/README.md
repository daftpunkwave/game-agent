# Applications (`apps/`)

English | [中文](README.zh.md)

The `apps/` workspace contains user-facing executable applications built on top of `@game-agent/*` packages.

## Directory map

| Directory | Package | Role |
|---|---|---|
| [`cli/`](cli/README.md) | `@game-agent/cli` | The `game-agent` command-line binary for behavior tree checks, simulated runs, fleet operations, MCP agent hosting, and `--profile` launcher boots |
| [`web/`](web/README.md) | `@game-agent/web-frontend` | The browser page of the `web` profile: a Vite build of the `@game-agent/client-web` boot shell, served by `@game-agent/web-app` |

## Conventions

- Applications compose workspace packages explicitly at their entry points and follow the same TypeScript composite project setup (`pnpm sync:projects`) and file-header checks (`pnpm check:headers`) as `packages/`.
- See [docs/architecture.md](../docs/architecture.md) for how applications bind `TransportAdapter`, `DecisionEngine`, and `GameAgentHost`.
