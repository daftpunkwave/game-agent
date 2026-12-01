# Protocol Subsystem

English | [中文](protocol.zh.md)

The `protocol` subsystem (`packages/protocol/`) owns the boundary between any game connection and the agent's cognition layer. Nothing crosses between the transport and cognition except through these four pure packages.

## Packages

| Package | Role | Key Exports |
|---|---|---|
| [`@game-agent/contracts`](../../packages/protocol/contracts/README.md) | Protocol vocabulary and `TransportAdapter` port | `TransportAdapter`, `GameIntent`, `CommandReceipt`, `CommandStatus`, `RawGameEvent`, `RawSnapshot`, `ActionSpec`, `validateJson` |
| [`@game-agent/gateway`](../../packages/protocol/gateway/README.md) | Single egress and ingress gateways | `EgressGateway`, `IngressGateway`, `QuotaLimiter`, `VisibilityPolicy`, `cropFields`, `tagPlayerText` |
| [`@game-agent/inbox`](../../packages/protocol/inbox/README.md) | Cursor-addressed bounded event inbox | `EventInbox`, `InboxEntry`, `InboxOptions` |
| [`@game-agent/intent-ledger`](../../packages/protocol/intent-ledger/README.md) | Command lifecycle state machine | `IntentLedger`, `LedgerEntry`, `IntentState`, `SettlementMatch` |

## Egress path (`EgressGateway`)

Every command enters `EgressGateway.dispatch` and passes fixed ordered stages:

1. Validate `action` against the transport's current `ActionSpec` catalog (`UNKNOWN_ACTION`) and validate `args` against its JSON Schema (`INVALID_ARGS`).
2. Check and debit `QuotaLimiter` (`QUOTA_EXHAUSTED` if daily total or per-action caps are exceeded).
3. Record the `GameIntent` in `IntentLedger` (`recorded`) and wait a human-like jitter delay generated from the injected `Rng` (or abort cleanly if cancelled).
4. Mark the intent `sent`, call `transport.send`, and transition by receipt: `completed` (`succeeded`), `accepted` (`accepted` with `correlationId` and deadline), or `rejected` (`rejected`).

If `transport.send` throws, `IntentLedger` transitions the intent to `in-doubt` rather than `failed` or retrying blindly, protecting irreversible or resource-consuming actions (`ActionSpec.consumesResources`).

## Ingress path (`IngressGateway`)

Every server event and snapshot enters `IngressGateway`:

1. Match any `correlationId` against `IntentLedger` (`settleFromEvent`) to settle `accepted`, `overdue`, or `in-doubt` intents while raw metadata is available.
2. Crop `raw.fields` (or `raw.views` for `observe(rawSnapshot)`) through `VisibilityPolicy` in immutable order: field whitelist (default-deny), value coarsening (`bucket`, `bands`, `significant`), and size budget (`maxStringLength`, `maxArrayItems`, `maxFieldsPerView`).
3. Tag `raw.playerText` entries via `tagPlayerText` (`UntrustedText`) so chat or mail can never be mistaken for instructions.
4. Append deduplicated `AgentEvent` records into `EventInbox`, which maintains monotonic cursors, bounded memory capacity, and `dropped` overflow counters.
