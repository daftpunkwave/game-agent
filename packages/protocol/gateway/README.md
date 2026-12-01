---
description: "Single EgressGateway and IngressGateway enforcing action validation, daily quotas, jitter, three-stage visibility cropping, and untrusted text tagging."
kind: "package-library"
---

# @game-agent/gateway

English | [中文](README.zh.md)

## Summary

`@game-agent/gateway` implements the single outbound (`EgressGateway`) and inbound (`IngressGateway`) boundary for every headless game client. Callers route all proposed commands through `EgressGateway.dispatch` for schema validation, daily `QuotaLimiter` checks, `IntentLedger` recording, jitter delay, and receipt handling, while all raw game events and snapshots enter `IngressGateway.accept` and `IngressGateway.observe` for settlement, three-stage visibility cropping, player-text wrapping, and inbox storage. Transport throws leave intents `in-doubt` with zero automatic retries, and unlisted views or fields are dropped by default.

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

Use `@game-agent/gateway` inside an agent runtime (`@game-agent/agent-runtime`) or simulation harness whenever connecting a `TransportAdapter` to cognition. No code outside this package should call `TransportAdapter.send` or expose uncropped raw game payloads to a behavior tree or LLM. It is a pure library with no kernel plugin interface.

### Entry point

Instantiate `EgressGateway` and `IngressGateway` with injected ports (`Clock`, `Rng`, `IdSource`, `IntentLedger`, `EventInbox`, `TraceSink`, `VisibilityPolicy`, and `QuotaLimiter`). See [`src/index.ts`](src/index.ts) for every exported type and helper.

```ts
import { EgressGateway, IngressGateway, QuotaLimiter } from '@game-agent/gateway'

const quota = new QuotaLimiter({ dailyTotal: 500, dayOffsetMinutes: 480 }, clock)
const egress = new EgressGateway({ transport, ledger, quota, clock, rng, ids, jitter: { minMs: 300, maxMs: 1200 }, delay, trace })
const ingress = new IngressGateway({ ledger, inbox, policy: visibilityPolicy, trace })

egress.setCatalog(await transport.listActions())
const outcome = await egress.dispatch({ agentId: 'a1', action: 'harvest', args: { plot: 1 }, source: 'tree' })
```

`EgressGateway.dispatch` returns `{ kind: 'refused', code }` (`UNKNOWN_ACTION`, `INVALID_ARGS`, `QUOTA_EXHAUSTED`, or `CANCELLED`), `{ kind: 'dispatched', entry }`, or `{ kind: 'in-doubt', entry }` if `transport.send` throws. `IngressGateway.accept` returns `{ kind: 'stored', entry, settlement }` or `{ kind: 'duplicate', settlement }` when `EventInbox` deduplicates the event ID.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`EgressGateway.dispatch` runs fixed ordered checks before touching the transport: catalog lookup, `validateJson` parameter check, `QuotaLimiter.consume`, `IntentLedger.record` (generating `idempotencyKey` as `${agentId}:${intentId}`), randomized jitter via `rng.next()` (cancelling unsent on abort), `markSent`, and `transport.send` (marking `in-doubt` on throw instead of retrying). `EgressGateway.actions()` sorts `ActionSpec` entries by UTF-16 code units (`compareCodeUnits`) for stable downstream prompt construction. `IngressGateway.accept` runs four immutable stages: `IntentLedger.settleFromEvent` using raw `correlationId`, `cropFields` (stage 1: default-deny dotted-path whitelist; stage 2: `bucket`/`bands`/`significant` coarsening; stage 3: `maxFieldsPerView`, `maxStringLength`, and `maxArrayItems` budget), `tagPlayerText` (`DEFAULT_SCREEN_RULES`: `claims-authority`, `requests-assets`, `requests-commitment`; default length cap `500`), and `EventInbox.append`, writing a `TraceRecord` with `CropAudit` details.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting gateways, quota limiter, untrusted text, and visibility cropping |
| [`src/egress.ts`](src/egress.ts) | `EgressGateway`, `ProposedCommand`, `RefusalCode`, `DispatchOutcome`, `JitterPolicy` |
| [`src/ingress.ts`](src/ingress.ts) | `IngressGateway`, `IngressDependencies`, `IngressOutcome`, four-stage inbound pipeline |
| [`src/visibility.ts`](src/visibility.ts) | `VisibilityPolicy`, `Coarsening`, `VisibilityBudget`, `CropAudit`, and three-stage `cropFields` |
| [`src/untrusted-text.ts`](src/untrusted-text.ts) | `TextScreenRule`, `DEFAULT_SCREEN_RULES`, and `tagPlayerText` (`UntrustedText` wrapper) |
| [`src/quota.ts`](src/quota.ts) | `QuotaLimiter`, `QuotaPolicy`, and `QuotaDecision` with UTC-offset daily rollover |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/protocol/`](../README.md) — group overview of the boundary layer.
- [Protocol Subsystem](../../../docs/subsystems/protocol.md) — architectural rationale for fixed stage ordering.
- [`@game-agent/contracts`](../contracts/README.md) — `TransportAdapter`, `Observation`, `AgentEvent`, and `UntrustedText` types.
- [`@game-agent/inbox`](../inbox/README.md) — bounded cursor storage filled by `IngressGateway.accept`.
- [`@game-agent/intent-ledger`](../intent-ledger/README.md) — state machine updated by `EgressGateway` and `IngressGateway`.

-----

<a id="model-experience"></a>
## Model Experience

### `IngressGateway` and `EgressGateway.actions()`

#### What the model sees

Models see only `Observation` views and `AgentEvent` payloads produced after `cropFields` strips unlisted views/fields, coarsens numbers, and truncates long strings/arrays, plus player messages isolated as `UntrustedText` (`speaker`, `channel`, `text`, heuristic `flags`) and `ActionSpec[]` catalogs sorted deterministically by `EgressGateway.actions()`.

#### Token effect

Three-stage cropping bounds every snapshot and event with `maxFieldsPerView`, `maxStringLength`, `maxArrayItems`, and numeric coarsening (`bucket`, `bands`, `significant`), while `tagPlayerText` caps each player message (`maxPlayerTextLength` defaults to `500` chars).

#### KV Cache effect

Sorting `EgressGateway.actions()` with `compareCodeUnits` preserves a stable tool-definition ordering across steps when the catalog is unchanged, preventing cache busting from map iteration order, while numeric coarsening reduces churn in `Observation` snapshots.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect deterministic gateway policies and heuristic text screening.

- **Heuristic text flags are not a security boundary**: `tagPlayerText` runs regex rules (`DEFAULT_SCREEN_RULES`, English baseline) that annotate `UntrustedText.flags` as inputs for rule nodes; non-English locales must pass custom `screenRules`, and rule enforcement remains separate.
- **No automatic command retries**: When `transport.send` throws, `EgressGateway` transitions the intent to `in-doubt` without retrying, requiring caller reconciliation via `TransportAdapter.queryCommand`.
- **Default-deny visibility policy**: Any view name or event type missing from `VisibilityPolicy.views` or `VisibilityPolicy.events` has all fields dropped (`observe` omits unlisted views entirely).
- **In-memory daily quota counters**: `QuotaLimiter` tracks usage per agent in an in-memory map and discards past-day counts on rollover; counters do not survive process restarts.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
