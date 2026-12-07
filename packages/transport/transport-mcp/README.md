---
description: "McpTransportAdapter library bridging Streamable HTTP or stdio MCP game servers to the game-agent TransportAdapter port."
kind: "package-library"
---

# @game-agent/transport-mcp

English | [中文](README.zh.md)

## Summary

`@game-agent/transport-mcp` implements `TransportAdapter` over a Model Context Protocol (MCP) client session for games and local mod bridges exposing MCP tools. Callers pass an `McpTransportConfig` selecting a `streamable-http` or `stdio` connection, reserved tool names for snapshots, events, and command status, and optional resource-consuming tool markers. The adapter converts remaining MCP tools into `ActionSpec` definitions, normalizes structured or text tool receipts, and optionally pulls events by cursor. It forwards each intent's idempotency key and declares server support only when configured; it never retries commands automatically.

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

Construct `McpTransportAdapter` directly when wiring a game-client composition root or test rig to an MCP server.

### When to choose it

Use this library when a game or bridge exposes actions, state snapshots, and optional status or event endpoints as MCP tools over HTTP or stdio. Consuming call sites such as `@game-agent/app` and CLI game runners inject it into `@game-agent/agent-runtime` behind the `TransportAdapter` port; choose `@game-agent/transport-simulated` for offline deterministic simulations without an MCP process.

### Entry point

Instantiate `McpTransportAdapter` with `McpTransportConfig` and call `connect()` before invoking `listActions()`, `send()`, `snapshot()`, `queryCommand()`, or `poll()`; an unconnected call throws `GameAgentError` with code `'MCP_NOT_CONNECTED'`, and snapshot tool errors throw `'MCP_SNAPSHOT_FAILED'`.

```ts
import { McpTransportAdapter } from '@game-agent/transport-mcp'

const adapter = new McpTransportAdapter({
  connection: { kind: 'streamable-http', url: 'http://127.0.0.1:18080/mcp' },
  agentId: 'farmer',
  snapshotTool: 'get_state',
  eventsTool: 'poll_events',
  statusTool: 'command_status',
  resourceConsumingTools: ['buy'],
  honorsIdempotencyKey: true,
  maxPagesPerPoll: 10,
  callTimeoutMs: 5000,
})

await adapter.connect()
const actions = await adapter.listActions()
const snapshot = await adapter.snapshot('farmer')
```

See [`src/index.ts`](src/index.ts), [`src/adapter.ts`](src/adapter.ts), and [`src/session.ts`](src/session.ts) for exact configuration types, `McpSessionFactory` injection, and error codes.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`McpTransportAdapter` keeps all `@modelcontextprotocol/client` imports isolated in [`src/session.ts`](src/session.ts) behind the narrow `McpSession` interface so SDK types never leak across the `TransportAdapter` boundary.

### Design notes

- **Tool-to-action projection**: `listActions()` filters out `snapshotTool`, `eventsTool`, and `statusTool`, converts remaining tools into `ActionSpec` values, and sets `consumesResources: true` for names listed in `resourceConsumingTools`. It fails during startup if a configured action is not exposed.
- **Idempotent calls**: `send()` places `GameIntent.idempotencyKey` in `_meta["game-agent/idempotencyKey"]`; `honorsIdempotencyKey` is false by default and declares that the server deduplicates the key. The adapter never retries automatically.
- **Capabilities declaration**: `capabilities` sets `honorsIdempotencyKey` from configuration, `deliversEvents: config.eventsTool !== undefined`, and `canPauseGameTime: config.canPauseGameTime ?? false`.
- **Receipt normalization**: `send()` checks `structuredContent.receipt` (`'accepted'` requiring string `correlationId`, `'rejected'`, or `'completed'`) and falls back to `isError` (`'rejected'`) or plain text (`'completed'`); `'accepted'` without `correlationId` throws `GameAgentError` (`'MCP_RECEIPT_INVALID'`).
- **Pull-based events and status**: `poll()` follows `hasMore` for at most `maxPagesPerPoll` pages (default `10`), maps valid `playerText` entries, and updates `eventCursor`. If pages remain, the runtime is woken to step again; `queryCommand()` calls `statusTool` with `{ correlationId }` or returns `{ kind: 'unknown' }`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting adapter and session modules |
| [`src/adapter.ts`](src/adapter.ts) | `McpTransportAdapter` and `McpTransportConfig` implementation |
| [`src/session.ts`](src/session.ts) | `McpConnection`, `McpSession`, and `connectMcpSession` SDK wrapper |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Transport Group Overview](../README.md) — compares shipped `TransportAdapter` packages.
- [Transport Subsystem](../../../docs/subsystems/transport.md) — protocol conventions for MCP receipts, polling, and simulated games.
- [Adding a Game Adapter](../../../docs/cookbook/adding-a-game-adapter.md) — guide to authoring new game adapters and visibility policies.
- [`@game-agent/contracts`](../../protocol/contracts/README.md) — defines `TransportAdapter`, `GameIntent`, and `RawGameEvent`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/gateway` and `@game-agent/decision`: `McpTransportAdapter` supplies the `ActionSpec` definitions, raw snapshots, and pulled events that `IngressGateway` crops before behavior trees or `DecisionEngine` expose selected actions to the model.

#### KV Cache effect

None directly; action definitions discovered via `listActions()` enter model tool lists downstream only when named in a `decision` node whitelist.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/adapter.ts`](src/adapter.ts) and [`src/session.ts`](src/session.ts):

- Commands are never retried automatically, even when `honorsIdempotencyKey` is enabled; the key lets a server safely deduplicate a repeated call if a separate retry policy is added.
- Event delivery relies strictly on cursor-based `poll()` calls against `eventsTool`; MCP server push notifications are ignored because they carry no durable replay guarantee.
- `eventCursor` starts as `null` in memory on each adapter instance and is not persisted across process restarts.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
