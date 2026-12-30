---
description: "Single EgressGateway and IngressGateway enforcing action validation, daily quotas, jitter, three-stage visibility cropping, and untrusted text tagging."
kind: "package-library"
---

# @game-agent/gateway

English | [中文](README.zh.md)

## Summary

`@game-agent/gateway` connects a headless client to a game through a single outbound and a single inbound gateway. `EgressGateway` checks commands against visible state, exclusive groups, and daily quotas before sending them. `IngressGateway` filters observations, events, and command results to the fields each agent may see. A send error leaves the intent `in-doubt` without an automatic retry.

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

Use `@game-agent/gateway` in an agent runtime (`@game-agent/agent-runtime`) or simulation runner to connect a `TransportAdapter` to cognition. Only the outbound gateway calls `TransportAdapter.send`. Behavior trees and LLMs receive cropped game data.

### Entry point

Instantiate `EgressGateway` and `IngressGateway` with injected ports (`Clock`, `Rng`, `IdSource`, `IntentLedger`, `EventInbox`, `TraceSink`, `VisibilityPolicy`, and `QuotaLimiter`). See [`src/index.ts`](src/index.ts) for every exported type and helper.

```ts
import { EgressGateway, IngressGateway, QuotaLimiter } from '@game-agent/gateway'

const quota = new QuotaLimiter({ dailyTotal: 500, dayOffsetMinutes: 480 }, clock)
const ingress = new IngressGateway({ ledger, inbox, policy: visibilityPolicy, trace })
let latestObservation = ingress.observe(await transport.snapshot('a1'))
const egress = new EgressGateway({
  transport, ledger, quota, clock, rng, ids, jitter: { minMs: 300, maxMs: 1200 }, delay, trace,
  observation: () => latestObservation,
})

egress.setCatalog(await transport.listActions())
const outcome = await egress.dispatch({ agentId: 'a1', action: 'harvest', args: { plot: 1 }, source: 'tree' })
```

`EgressGateway.dispatch` returns `{ kind: 'refused', code }` before sending, `{ kind: 'in-doubt', entry }` if the send throws, or `{ kind: 'dispatched', entry }` after receiving a receipt. Check `entry.state` to distinguish a game rejection (`rejected`), pending work (`accepted`), and success (`succeeded`). A refusal after recording an intent includes its `intentId`. `IngressGateway.accept` returns `{ kind: 'stored', entry, settlement }` or `{ kind: 'duplicate', settlement }` when the inbox recognizes a duplicate event.

### Check action availability

Keep `latestObservation` up to date with the output of `IngressGateway.observe`. Call `egress.availability(agentId, action)` to preview the catalog and [action semantics](../contracts/README.md) without reserving a group or spending quota.

| Result | Meaning |
|---|---|
| `available` | The semantic checks pass. Dispatch still validates arguments and checks quota. |
| `UNKNOWN_ACTION` | The catalog does not list this action. |
| `PRECONDITION_UNKNOWN` | The agent has no matching observation, or a required view or top-level field is missing. |
| `PRECONDITION_UNMET` | A visible value fails a comparison. Numeric comparisons never convert strings. |
| `ACTION_CONFLICT` | An unresolved intent holds the same agent's exclusive group. |

Dispatch checks all declared conditions before reserving quota and again after jitter. It reserves the group when recording the intent. The reservation lasts until the ledger reaches a terminal state, including during overdue reconciliation or an uncertain send. Other refusal codes are `INVALID_ARGS`, `QUOTA_EXHAUSTED`, and `CANCELLED`.

### Cancel an unsent command

An already aborted `signal` returns `CANCELLED` without recording an intent. Aborting during jitter immediately closes the unsent intent and frees the exclusive group, even if the delay ignores cancellation. Cancellation or a failed precondition recheck returns the quota held by `QuotaLimiter.reserve()` exactly once to the original day.

The optional fourth argument of `dispatch(command, signal, onReceipt, lifecycle)` supplies a synchronous `lifecycle.onSending()` callback. It runs just after `markSent` and before `transport.send`. Use this callback to stop forwarding task cancellation to the command. The transport still receives `signal`. Once sent, a command counts against quota even if the game rejects it or delivery becomes uncertain.

### Merge observation patches

Crop every update with `IngressGateway.observe`. A patch replaces each supplied top-level field in a view. Call `visibleRoots(view, patch)` with the raw fields of that view to identify which previous values to clear. For example, if the policy allows `profile.name` and the new `profile` contains only hidden fields, the previous name must disappear.

After merging the cropped values, call `retainVisible(observation)`. It applies the whitelist in policy order and limits each view to `maxFieldsPerView` matching rules. Each nested path counts separately. A rule for a parent keeps its entire cropped value. This pass leaves precision and string lengths unchanged. Policy and data lookups use own properties only.

### Expose action results

Set `VisibilityPolicy.actionResults` by action name to allow selected receipt and status-query fields. For example, these rules allow a count from one action and a scalar value or player-visible failure reason from another.

```ts
const actionResults = {
  activate: { fields: [{ path: 'count' }] },
  inspect: { fields: [{ path: 'value' }, { path: 'reason' }] },
}
```

`IngressGateway.commandFeedback` exposes status and identifying metadata by default. For a successful result, list object fields directly or use `value` for a non-object result. A game rejection or failure exposes its `reason` only if explicitly allowed. Only allow reasons suitable for players. Transport exceptions and deadline diagnostics stay private. Event settlements follow `VisibilityPolicy.events` by event type. All allowed fields pass through the same coarsening and size limits.

### Protect sends across handoff and restart

A reused correlation ID yields `in-doubt` and suppresses the acceptance callback. For uncertain sends in the current session, the gateway also blocks an identical action and arguments from the same agent until the intent reaches a terminal state.

Supply `authorize(command, intentId?)` to check ownership before admission and again before delivery. The optional `beforeSend()` hook lets the host persist the ledger and `egress.quotaCheckpoint()` together before transport starts. A write failure returns `CHECKPOINT_FAILED`. The gateway checks cancellation, visible conditions and ownership again after the write. Revoked authority returns `NOT_AUTHORIZED`.

Restore the ledger and call `egress.restoreQuota(checkpoint, agentId)` before `setCatalog` rebuilds exclusive groups. Resource-consuming intents also carry `resourceRecovery` checkpoint entries with their reservation identity and pending settlement. Reconciliation recovers or transfers those reservations under the current owner, then retries the recorded commit or release. Until a recovered intent settles or is proven safely released, dispatch rejects a matching agent, action and arguments with `ACTION_CONFLICT`, even without a group.

Use `QuotaPolicy.dailyTotal` for all actions, `dailyPerAction` for individual actions and `dailyGroups` for shared limits. For example, `dailyGroups: [{ actions: ['chat', 'mail'], limit: 5 }]` allows five sends per agent per day across both actions. List one or more action names per group without duplicates. Names must be nonempty and have no leading or trailing whitespace. Counts must be nonnegative safe integers. A zero limit blocks the action.

An action must fit every group it belongs to. `QuotaLimiter` sums the existing per-action counts, including reservations, and reports `scope: 'group'` when a group is full. Restoring a checkpoint with a different grouping applies the new limits to the recorded counts. `dayOffsetMinutes` sets the daily reset relative to UTC in whole minutes.

Use `QuotaPolicy.spending` to set `currency`, `dailyLimit` and `totalLimit` per agent. The gateway sums matching `semantics.costs` and returns `COST_UNKNOWN` if a resource-consuming action omits costs. A checkpoint excludes reservations still in jitter and counts commands staged for delivery. The accounting currency and day offset must match on restore.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`EgressGateway.actions()` sorts `ActionSpec` entries with `compareCodeUnits`. Dispatch creates an `idempotencyKey` of `${agentId}:${intentId}` and uses the ledger entry to track each reservation. `IngressGateway.accept` first matches a settlement by `correlationId`. Then `cropFields` applies the field whitelist, numeric coarsening, and size budget. Finally `tagPlayerText` labels player messages and `EventInbox.append` stores the event.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting gateways, quota limiter, untrusted text, and visibility cropping |
| [`src/egress.ts`](src/egress.ts) | `EgressGateway`, `ActionAvailability`, `ProposedCommand`, `RefusalCode`, `DispatchOutcome`, and `JitterPolicy` |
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

The decision runtime can present cropped `Observation` views, `AgentEvent` payloads, and `ActionFeedback` alongside the permitted actions and their current availability. Player messages remain separate `UntrustedText` data.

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
- **Declared costs**. The gateway reserves the catalog amount for each send. It cannot infer unreported or variable charges from the game.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
