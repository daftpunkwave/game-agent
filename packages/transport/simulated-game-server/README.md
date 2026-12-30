---
description: "Loopback HTTP server that serves the simulated game to agents over MCP, one endpoint per account, with a service credential, an account data API, and an optional clock control API."
kind: "package-library"
---

# @game-agent/simulated-game-server

English | [中文](README.zh.md)

## Summary

`@game-agent/simulated-game-server` runs `@game-agent/simulated-game` behind a loopback HTTP listener so agents reach it with `game-agent run --config` and no code changes. Each account has an MCP endpoint; a service credential guards every request; a REST API reads and writes account data; an optional control credential changes the game clock's rate, pauses it, or steps it. Start it with `game-agent sim-server` or `startSimulatedGameServer`. It is development and test infrastructure, not a production game server.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Run the CLI for manual play, or call `startSimulatedGameServer` from tests with a `ManualClock` and injected timers.

### When to choose it

Use it to exercise agents end to end over MCP: several accounts, settlements that arrive later, event cursors across reconnects, wrong credentials, account data, and accelerated time. [`examples/simulated-game-server/`](../../../examples/simulated-game-server/README.md) holds ready agent configs.

| Surface | Path | Credential |
|---|---|---|
| MCP for one account | `POST /accounts/{accountId}/mcp` | service |
| Account directory | `GET /service/accounts` | service |
| Account data | `GET /service/accounts/{id}/data`, `GET`/`PUT`/`DELETE /service/accounts/{id}/data/{namespace}/{key}` | service |
| Game clock | `GET`/`POST /control/clock` with `{ rate?, paused?, stepMs? }` | control |

The [account directory](../simulated-game/README.md) can assign a public `speakerRef` to each player. For example, an account in the `--accounts` file can carry `"speakerRef": "player:fa715b39"`. The server includes this value in the chat event's `playerText` across MCP reconnects. Set `visibility.events["chat.message"].exposeSpeakerRef` to `true` to let the agent receive it. The default visibility policy withholds the reference.

### Entry point

Credentials arrive as `Authorization: Bearer <key>` or `?key=<key>`; the header wins. Errors are JSON `{ error: { code, message } }`.

```ts
import { startSimulatedGameServer } from '@game-agent/simulated-game-server'
import { systemClock, systemRng } from '@game-agent/ports'

const server = await startSimulatedGameServer({ serviceCredential: process.env['GAME_AGENT_SIM_SERVICE_KEY'] ?? '', baseClock: systemClock, rng: systemRng, rate: 60 })
server.accountUrl('account-1') // http://127.0.0.1:<port>/accounts/account-1/mcp
await server.close()
```

See [`src/server.ts`](src/server.ts) for options and [`src/routes.ts`](src/routes.ts) for routes and status codes.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`startSimulatedGameServer` composes `GameClock`, `GameWorld`, `SimulatedGameService` (the `GameService` adapter), `createMcpGameHandler`, an `AccountDataStore`, and a router, then binds a Node `http` listener.

### Design notes

- **Security**: the listener binds loopback only and answers 421 when `Host` is not a loopback name, which blocks DNS rebinding. Credentials must be at least 16 characters and are compared by SHA-256 digest with `timingSafeEqual`. Unauthenticated requests get 401 before any account lookup, `redactUrl` removes query credentials from logged URLs, and bodies are capped at 1 MB.
- **One timer**: the server arms one timer for the world's next due happening and re-arms it after every request and clock change, instead of polling.
- **Time**: receipts and events report times on the base clock agents share, so agents compute correct deadlines at any rate.
- Keep the opaque MCP cursor intact across reconnects. Each service instance gives its world a new generation ID. A cursor from a previous generation, another account or a legacy numeric log restarts at the oldest retained event and reports `gap: true`. Event and command IDs include the generation, so an earlier command reads as `unknown` even if the new world has settled a command at the same position. Idempotency records last only within the running world and its retention limit.

### Source map

| File | Role |
|---|---|
| [`src/server.ts`](src/server.ts) | Composition, loopback listener, wake-up timer |
| [`src/routes.ts`](src/routes.ts) | MCP, service, and control routes; error mapping |
| [`src/credentials.ts`](src/credentials.ts) | Credential parsing, constant-time comparison, URL redaction |
| [`src/game-service.ts`](src/game-service.ts) | `SimulatedGameService` adapting `GameWorld` to `GameService` |
| [`src/accounts-file.ts`](src/accounts-file.ts) | `loadAccountDirectory` for `--accounts` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/simulated-game`](../simulated-game/README.md) — the game rules, clock, and account data stores.
- [`@game-agent/mcp-game-server`](../mcp-game-server/README.md) — the MCP binding used for each account endpoint.
- [CLI](../../../apps/cli/README.md) — `game-agent sim-server` and `game-agent run`.
- [Transport Subsystem](../../../docs/subsystems/transport.md) — the conventions both sides share.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/transport-mcp`, `@game-agent/gateway`, and `@game-agent/decision`: actions, snapshots, and events served here reach a model only as cropped observations and offered tools.

#### KV Cache effect

None directly; the served action list is stable for a running server.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- World state lives in memory and is lost on restart; with `--data-dir`, account data survives.
- `game-agent run` configurations carry only a URL, so agents started that way send the credential as `?key=`.
- There is no rate limiting or TLS; the server is meant for one trusted machine.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
