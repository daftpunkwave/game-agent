---
description: "The transport package group: TransportAdapter implementations connecting headless game-agent clients to external games and in-memory simulations."
kind: "package-group"
---

# transport/ — Game Transport Adapters

English | [中文](README.zh.md)

## Summary

The `transport/` package group isolates game-specific wire protocols behind the [`TransportAdapter`](../protocol/contracts/README.md) port from `@game-agent/contracts`. Each adapter translates game actions, player-visible state snapshots, command receipts, and server events without importing cognition or kernel code. Choose `@game-agent/transport-mcp` when connecting to a local mod or bridge exposing MCP tools, and choose `@game-agent/transport-simulated` for deterministic in-memory simulations and tests. Protocol packages enforce visibility cropping and safety boundaries after transport delivery.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Each directory below implements `TransportAdapter` as a standalone library package:

| Package | Role |
|---|---|
| [`transport-mcp/`](transport-mcp/README.md) | Bridges Streamable HTTP or stdio MCP servers into `TransportAdapter` actions, snapshots, status queries, and cursor-polled events |
| [`transport-simulated/`](transport-simulated/README.md) | Provides a deterministic in-memory farm game over an injected `Clock` for tests, demos, and visibility-policy verification |

<a id="related-documentation"></a>
## Related documentation

- [Transport Subsystem](../../docs/subsystems/transport.md) — shared adapter conventions, capabilities, and protocol comparison.
- [Adding a Game Adapter](../../docs/cookbook/adding-a-game-adapter.md) — step-by-step guide to implementing a new `TransportAdapter` and `VisibilityPolicy`.
- [`@game-agent/contracts`](../protocol/contracts/README.md) — port definitions (`TransportAdapter`, `ActionSpec`, `CommandReceipt`, `RawSnapshot`, `RawGameEvent`).
- [Workspace Package Groups](../README.md) — repository dependency rules and group index.

<a id="dev-note"></a>
## Dev Note

None.
