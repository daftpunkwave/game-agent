# Adding a Game Adapter

English | [中文](adding-a-game-adapter.zh.md)

A game connects to **game-agent** through an adapter implementing [`TransportAdapter`](../../packages/protocol/contracts/README.md) under `packages/transport/`. The runtime routes every command through `EgressGateway` and every inbound snapshot or event through `IngressGateway`, so adapters stay focused on protocol translation.

## 1. Implement the `TransportAdapter` port

Implement every required method and declare accurate `TransportCapabilities`:

| Member | Contract |
|---|---|
| `capabilities` | Honestly report `{ honorsIdempotencyKey, deliversEvents, canPauseGameTime }`; `EgressGateway` and recovery policies adapt to these flags |
| `connect(signal?)` / `close()` | Open and release the transport session cleanly while honoring cancellation signals |
| `listActions(signal?)` | Return `ActionSpec[]` (`name`, `description`, `parameters`, `consumesResources`, optional `tags`) |
| `send(intent, signal?)` | Translate one `GameIntent` (`agentId`, `action`, `args`, `idempotencyKey`) into `completed`, `accepted` (with `correlationId`), or `rejected` |
| `snapshot(agentId, signal?)` | Return `RawSnapshot` keyed by player-facing view (`{ agentId, takenAt, views }`) |
| `subscribe(listener)` | Register a push listener for `RawGameEvent` and return an unsubscribe callback |
| `poll?(signal?)` | Optional pull hook invoked once per step when the transport has no push channel (for example [`McpTransportAdapter`](../../packages/transport/transport-mcp/README.md)) |
| `queryCommand?(correlationId, signal?)` | Optional reconciliation endpoint returning `pending`, `succeeded`, `failed`, or `unknown` |

Never catch transport send errors to silently resend an action whose `consumesResources` is `true` unless the server guarantees `honorsIdempotencyKey`.

## 2. Translate player-authored text safely

Populate `RawGameEvent.playerText` with `{ speaker, channel, text }` entries whenever chat, mail, or signs enter from other players. `IngressGateway` wraps those strings with `tagUntrustedText` before inserting into `EventInbox`, preventing prompt injection from looking like system rules.

## 3. Author a three-stage `VisibilityPolicy`

Write a [`VisibilityPolicy`](../../packages/protocol/gateway/README.md) alongside your adapter example or integration config. The gateway executes three immutable stages in order:

1. Field whitelist (`views` and `events` `FieldRule[]`, default-deny for anything unlisted).
2. Value coarsening (`bucket`, `bands`, or `significant` precision reduction).
3. Size budget (`maxStringLength`, `maxArrayItems`, `maxFieldsPerView`).

```json
{
  "views": {
    "city": {
      "fields": [
        { "path": "food" },
        { "path": "wood" },
        { "path": "farmLevel" }
      ]
    }
  },
  "events": {
    "farm.upgraded": {
      "fields": [{ "path": "farmLevel" }],
      "tags": ["spending"]
    }
  },
  "budget": {
    "maxStringLength": 200,
    "maxArrayItems": 20,
    "maxFieldsPerView": 20
  }
}
```

## 4. Enforce layer boundaries and verify

Keep your transport package inside `packages/transport/<name>` (see [adding a package](adding-a-package.md)): depend only on protocol/utility packages and transport protocol SDKs, never import cognition (`agent-runtime`, `decision`, `behavior-tree`) or kernel packages, and verify with simulated/in-memory contract tests plus `pnpm check`.
