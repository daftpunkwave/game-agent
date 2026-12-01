---
description: "The protocol package group: game-to-agent vocabulary, TransportAdapter port, single ingress/egress gateways, bounded inbox, and intent ledger under packages/protocol/."
kind: "package-group"
---

# protocol/ — Game Protocol Boundary

English | [中文](README.zh.md)

## Summary

The `protocol` package group owns the sole boundary between any game connection and the agent's cognition layer. All game commands pass through `EgressGateway` (`@game-agent/gateway`) and `IntentLedger` (`@game-agent/intent-ledger`), while all server events and snapshots pass through `IngressGateway` and `EventInbox` (`@game-agent/inbox`) using the shared types in `@game-agent/contracts`. Because layer boundaries forbid direct transport or I/O dependencies here, `TransportAdapter` implementations live in `packages/transport/`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These four pure library packages enforce the single-egress and single-ingress invariants of every agent runtime.

| Package | Kind | Role |
|---|---|---|
| [`contracts/`](contracts/README.md) | `package-library` | `TransportAdapter` port, `GameIntent`, `CommandReceipt`, `RawGameEvent`, `Observation`, `UntrustedText`, and `validateJson` |
| [`gateway/`](gateway/README.md) | `package-library` | `EgressGateway`, `IngressGateway`, three-stage `cropFields`, `tagPlayerText`, and daily `QuotaLimiter` |
| [`inbox/`](inbox/README.md) | `package-library` | Cursor-addressed bounded `EventInbox` with sliding-window `eventId` deduplication |
| [`intent-ledger/`](intent-ledger/README.md) | `package-library` | `IntentLedger` command state machine, correlation-ID settlement, overdue detection, and reconciliation |

<a id="related-documentation"></a>
## Related documentation

- [Protocol Subsystem](../../docs/subsystems/protocol.md) — fixed stage order across egress, ingress, and ledger settlement.
- [Architecture](../../docs/architecture.md) — end-to-end dataflow from `TransportAdapter` to `TreeRunner` and `DecisionEngine`.
- [Adding a game adapter](../../docs/cookbook/adding-a-game-adapter.md) — how transport adapters implement `TransportAdapter` from `@game-agent/contracts`.

<a id="dev-note"></a>
## Dev Note

None.
