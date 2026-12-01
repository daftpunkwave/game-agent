---
description: "Command lifecycle state machine tracking intents from recorded through sent, accepted, overdue, in-doubt, and correlation-ID settlement."
kind: "package-library"
---

# @game-agent/intent-ledger

English | [中文](README.zh.md)

## Summary

`@game-agent/intent-ledger` tracks every game command from `record` through `sent`, `accepted`, `overdue`, or `in-doubt` to terminal settlement so an `accepted` receipt is never mistaken for completion. `EgressGateway` and `IngressGateway` (`@game-agent/gateway`), plus runtime reconcilers (`@game-agent/agent-runtime`), mutate `IntentLedger` using an injected `Clock`. Settlement matches events strictly by server-issued `correlationId`, and transport throws become `in-doubt` rather than triggering automatic retries. All ledger entries reside in memory; callers handle long-term persistence and overdue queries via `TransportAdapter.queryCommand`.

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

### When to use it

Use `@game-agent/intent-ledger` to enforce single-issue command accounting, compute overdue deadlines, settle asynchronous `accepted` commands from inbound events, and apply `TransportAdapter.queryCommand` reconciliation outcomes. It is a pure library with no kernel plugin entry.

### Entry point

Create `new IntentLedger({ clock, graceMs, graceRatio, defaultSettleMs })`, drive state transitions alongside `EgressGateway` and `IngressGateway`, and poll `collectOverdue()` periodically to reconcile timed-out intents. See [`src/index.ts`](src/index.ts) for all exported symbols.

```ts
import { IntentLedger } from '@game-agent/intent-ledger'

const ledger = new IntentLedger({ clock, graceMs: 5_000, graceRatio: 0.25, defaultSettleMs: 30_000 })
ledger.record(intent)
ledger.markSent(intent.intentId)
ledger.applyReceipt(intent.intentId, { kind: 'accepted', correlationId: 'corr-1', expectedSettleAt: clock.now() + 10_000 })
const match = ledger.settleFromEvent(rawEvent) // { kind: 'settled' | 'duplicate' | 'external' }
```

Invalid intent IDs or forbidden transitions throw `GameAgentError` with `DUPLICATE_INTENT`, `UNKNOWN_INTENT`, or `ILLEGAL_TRANSITION`. `settleFromEvent` ignores events without both `correlationId` and `settlement`, returning `{ kind: 'external' }` instead of throwing.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`IntentLedger` enforces an explicit transition table across nine states (`recorded`, `sent`, `accepted`, `overdue`, `succeeded`, `failed`, `rejected`, `in-doubt`, `unknown`), treating `succeeded`, `failed`, `rejected`, and `unknown` as terminal (`IntentLedger.isTerminal`). When `applyReceipt` handles an `accepted` receipt, it indexes `correlationId -> intentId` and computes `deadline` as `expectedSettleAt + max(graceMs, expectedDuration * graceRatio)` (or `now + defaultSettleMs` if `expectedSettleAt` is absent). `collectOverdue()` transitions expired `accepted` entries to `overdue` so the runtime can call `TransportAdapter.queryCommand` and pass the result to `resolveReconciliation`. If `pending` returns during reconciliation of an `in-doubt` entry, `resolveReconciliation` moves it to `unknown` because `in-doubt` has no `accepted` baseline. Every transition appends a timestamped record to `entry.history`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `IntentLedger`, `IntentState`, `LedgerEntry`, `SettlementMatch`, `LedgerOptions`, and transition rules |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/protocol/`](../README.md) — group index of the protocol boundary.
- [Protocol Subsystem](../../../docs/subsystems/protocol.md) — state diagram and reconciliation lifecycle.
- [`@game-agent/gateway`](../gateway/README.md) — drives `record`, `markSent`, `markInDoubt`, `applyReceipt`, and `settleFromEvent`.
- [`@game-agent/contracts`](../contracts/README.md) — defines `GameIntent`, `CommandReceipt`, `CommandStatus`, and `RawGameEvent`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/gateway` and `@game-agent/agent-runtime`, which expose settled `outcome`/`reason` fields to behavior-tree `action` nodes (`TreeHost.handleStatus`) and decision summaries without formatting prompts directly in this package.

#### KV Cache effect

This package has no direct KV Cache impact; keeping transient `accepted`/`overdue` polling inside the ledger and behavior tree avoids re-invoking LLM turns while commands wait for server settlement.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints follow the strict in-memory single-ledger model.

- **In-memory storage only**: `IntentLedger` holds all `entries` and `byCorrelation` mappings in memory without built-in persistence or pruning of terminal `LedgerEntry` records across long sessions.
- **Strict correlation-ID matching**: `settleFromEvent` matches only when both `event.correlationId` and `event.settlement` are present and `correlationId` was registered by an `accepted` receipt; an `in-doubt` command without a receipt cannot settle from events alone and relies on `resolveReconciliation`.
- **Reconciling `in-doubt` as `pending`**: Calling `resolveReconciliation(id, { kind: 'pending' })` on any state other than `overdue` (such as `in-doubt`) transitions the entry to `unknown` (`IntentLedger` line 172).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
