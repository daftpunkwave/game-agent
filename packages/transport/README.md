---
description: "The transport package group: both ends of game access, from TransportAdapter implementations for agents to the MCP game server binding and the simulated game it serves."
kind: "package-group"
---

# transport/ — Game Transport Adapters

English | [中文](README.zh.md)

## Summary

The `transport/` package group holds both ends of game access. On the agent side, adapters implement the [`TransportAdapter`](../protocol/contracts/README.md) port from `@game-agent/contracts`: choose `@game-agent/transport-mcp` for a game or bridge exposing MCP tools, and `@game-agent/transport-simulated` for deterministic in-memory tests. On the game side, `@game-agent/mcp-game-server` serves any `GameService` over the same MCP convention, and `@game-agent/simulated-game-server` uses it to serve the multi-account `@game-agent/simulated-game`. None of them imports cognition or kernel code; protocol packages crop visibility after delivery.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Each directory below is a standalone library package:

| Package | Role |
|---|---|
| [`transport-mcp/`](transport-mcp/README.md) | Bridges Streamable HTTP or stdio MCP servers into `TransportAdapter` actions, snapshots, status queries, and cursor-polled events |
| [`transport-simulated/`](transport-simulated/README.md) | Provides a deterministic in-memory farm game over an injected `Clock` for tests, demos, and visibility-policy verification |
| [`mcp-game-server/`](mcp-game-server/README.md) | Serves any `GameService` over MCP to one authenticated account per request, in the convention `transport-mcp` parses |
| [`simulated-game/`](simulated-game/README.md) | Protocol-free multi-account game with timed work, raids, chat, an accelerated clock, and account data stores |
| [`simulated-game-server/`](simulated-game-server/README.md) | Loopback HTTP server for the simulated game: per-account MCP endpoints, account data API, clock control (`game-agent sim-server`) |

<a id="related-documentation"></a>
## Related documentation

- [Transport Subsystem](../../docs/subsystems/transport.md) — shared adapter conventions, capabilities, and protocol comparison.
- [Adding a Game Adapter](../../docs/cookbook/adding-a-game-adapter.md) — step-by-step guide to implementing a new `TransportAdapter` and `VisibilityPolicy`.
- [`@game-agent/contracts`](../protocol/contracts/README.md) — port definitions (`TransportAdapter`, `ActionSpec`, `CommandReceipt`, `RawSnapshot`, `RawGameEvent`).
- [Workspace Package Groups](../README.md) — repository dependency rules and group index.

<a id="dev-note"></a>
## Dev Note

None.
