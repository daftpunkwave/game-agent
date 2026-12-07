# Transport Subsystem

English | [中文](transport.zh.md)

[`packages/transport/`](../../packages/transport/README.md) isolates every game protocol behind [`TransportAdapter`](../../packages/protocol/contracts/README.md). Transports translate commands, snapshots, and events without knowing anything about behavior trees, LLM adapters, or visibility cropping.

## Shipped adapters

| Package | Protocol | Capabilities | Intended Use |
|---|---|---|---|
| [`@game-agent/transport-mcp`](../../packages/transport/transport-mcp/README.md) | Streamable-HTTP MCP (`McpTransportAdapter`) | configurable `honorsIdempotencyKey` (default false), `deliversEvents: boolean`, configurable `canPauseGameTime` | Local game mods and game-server bridges exposing MCP tools |
| [`@game-agent/transport-simulated`](../../packages/transport/transport-simulated/README.md) | In-memory farm simulation (`SimulatedGameTransport`) | `honorsIdempotencyKey: true`, `deliversEvents: true`, `canPauseGameTime: false` | Deterministic accelerated simulations and gateway/tree integration tests |

## `McpTransportAdapter` conventions

- **Action projection**: Every MCP tool returned by `listTools` becomes an `ActionSpec` except the reserved `snapshotTool`, `eventsTool`, and `statusTool`. Tools listed in `resourceConsumingTools` are marked `consumesResources: true`; a configured name the game does not expose fails startup.
- **Structured receipts**: Tool calls inspect structured content `{ receipt: 'accepted' | 'rejected' | 'completed', correlationId?, expectedSettleAt?, reason?, outcome? }` and fall back to treating plain success text as `completed`. The intent idempotency key is sent in MCP `_meta`.
- **Pull-based events**: When `eventsTool` is configured, `poll()` follows `hasMore` up to `maxPagesPerPoll` (default `10`), maps valid `playerText`, and updates the stored cursor. More pages left at the limit wake the runtime for another step.

## `SimulatedGameTransport` conventions

- **Accelerated manual clock**: Reads time strictly from the injected `Clock` (`ManualClock` in CLI simulations); callers invoke `advance()` after moving the clock to release scheduled `farm.upgraded` settlement events.
- **Hidden state test hook**: Snapshots intentionally include an unlisted `intel` view alongside `city` so tests and CLI runs verify that `VisibilityPolicy` removes unwhitelisted fields before cognition sees them.

## Serving a game over MCP

- **Server binding**: [`@game-agent/mcp-game-server`](../../packages/transport/mcp-game-server/README.md) serves any `GameService` (actions, commands with an optional idempotency key, snapshots, events after a cursor, command status) with the reserved tools and receipt shapes above, one authenticated account per request.
- **Simulated game server**: [`@game-agent/simulated-game-server`](../../packages/transport/simulated-game-server/README.md) (`game-agent sim-server`) serves the multi-account [`@game-agent/simulated-game`](../../packages/transport/simulated-game/README.md) on a loopback port; protocol times use the shared clock while game time may run faster.

See [Adding a game adapter](../cookbook/adding-a-game-adapter.md) to implement a custom transport.
