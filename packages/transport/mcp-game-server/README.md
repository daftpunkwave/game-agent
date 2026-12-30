---
description: "MCP server binding that serves any game implementing the GameService port to one authenticated account per request, in the receipt and event-cursor convention of transport-mcp."
kind: "package-library"
---

# @game-agent/mcp-game-server

English | [中文](README.zh.md)

## Summary

`@game-agent/mcp-game-server` is the server side of the game protocol that `@game-agent/transport-mcp` speaks. A game implements the protocol-free `GameService` port; `createMcpGameHandler` serves it over MCP to one authenticated account per HTTP request, with reserved `get_state`, `poll_events`, and `command_status` tools. Choose it to expose a game or a game-server bridge to agents without touching MCP types. It does not authenticate, listen on sockets, or store anything.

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

Implement `GameService`, create one handler, and call `handle(request, accountId)` from your HTTP layer after authenticating the request.

### When to choose it

Use this library when a game, a test double, or a bridge to a real game server must be reachable by agents through `McpTransportAdapter`. `@game-agent/simulated-game-server` uses it for the simulated game. Agents need no code changes: the tool names, receipts (`accepted | rejected | completed` with `correlationId` and `expectedSettleAt`), event pages (`cursor`, `events`, `hasMore`, `gap`), and statuses follow the convention `transport-mcp` parses.

### Entry point

`handle` returns a Web `Response`. If a service throws, `onError` receives the exception and the client receives a generic tool error. A command may already have taken effect. The binding marks this error with `isError: true` and `structuredContent.receipt: 'in-doubt'` so the client can withhold a repeat command. Games should return a normal `rejected` receipt when they can confirm refusal.

```ts
import { createMcpGameHandler, type GameService } from '@game-agent/mcp-game-server'

const handler = createMcpGameHandler({ service: myGame satisfies GameService, serverName: 'my-game', serverVersion: '1.0.0' })
// In your HTTP layer, after checking the credential and choosing the account:
const response = await handler.handle(request, 'account-1')
```

See [`src/game-service.ts`](src/game-service.ts) for the port and [`src/handler.ts`](src/handler.ts) for tool names and result shapes.

To describe how an action is expected to behave, set `ActionSpec.semantics` in `GameService.actions`. The handler publishes `semantics`, `consumesResources`, and any `tags` under `_meta["game-agent/action"]` in `tools/list`. Omitting `semantics` preserves the original tool shape. The parameter schema and `tools/call` arguments stay unchanged. The game still validates each command and reports the actual outcome.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The handler wraps `createMcpHandler` from `@modelcontextprotocol/server`; this package is the only one that imports the server SDK.

### Design notes

- **Stateless per request**: every HTTP request builds a fresh low-level MCP `Server` bound to the account passed as `authInfo.clientId`. Reconnecting clients need no server-side session and resume by sending their last event cursor.
- `GameService.snapshot()` can return a full view map or `{ mode, views, removed? }`. Use `mode: 'patch'` for partial updates. Each `removed` entry identifies a top-level field by `{ view, field }`. The game supplies stable, player-visible `speakerRef` values on chat lines and sets `gap: true` when the cursor can no longer cover all prior events. Return the retained page and its next cursor even after a gap.
- **Tool projection**: `tools/list` returns the reserved tools first, then the account's actions; actions whose names collide with a reserved tool are dropped. Action parameter schemas are the `JsonObjectSchema` values of `ActionSpec`.
- **Results**: every result carries `accountId` and both text and structured content. Action calls return the service receipt; `poll_events` returns the service page with `accountId` added to each event; `command_status` maps `CommandStatus` to `{ status, expectedSettleAt?, outcome?, reason? }`.
- **Idempotency**: a non-empty string in the call's `_meta["game-agent/idempotencyKey"]` is passed to `GameService.execute`; the shared key is exported by `@game-agent/contracts`, and deduplication is the service's job.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel |
| [`src/game-service.ts`](src/game-service.ts) | `GameService` port, receipts, and event pages |
| [`src/handler.ts`](src/handler.ts) | `createMcpGameHandler`, reserved tool names, result mapping |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/transport-mcp`](../transport-mcp/README.md) — the agent-side adapter that consumes this convention.
- [`@game-agent/simulated-game-server`](../simulated-game-server/README.md) — a complete HTTP host built on this handler.
- [Transport Subsystem](../../../docs/subsystems/transport.md) — receipt, cursor, and status conventions.
- [`@game-agent/contracts`](../../protocol/contracts/README.md) — `ActionSpec`, `CommandStatus`, and `RawGameEvent`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/transport-mcp`, `@game-agent/gateway`, and `@game-agent/decision`: the action descriptions and parameter schemas a game returns from `GameService.actions` become `ActionSpec` values that decision nodes may offer to the model.

#### KV Cache effect

None directly; a game whose action list is stable across requests keeps the tool section of decision prompts stable.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- Only tools are served; MCP resources, prompts, and server notifications are not, because agents pull events by cursor.
- The handler trusts the account id its caller passes; authentication, transport security, and rate limits belong to the HTTP host.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
