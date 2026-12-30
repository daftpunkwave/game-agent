---
description: "Shared game-to-agent vocabulary, TransportAdapter port, cropped cognition types, and lightweight JSON Schema subset validation."
kind: "package-library"
---

# @game-agent/contracts

English | [中文](README.zh.md)

## Summary

`@game-agent/contracts` defines the shared types for game transports and the agent. A `TransportAdapter` supplies action descriptions, receipts, raw events, and snapshots. Behavior trees and decision engines use cropped `Observation`, `AgentEvent`, and `ActionFeedback` data. The package validates action metadata and a small JSON Schema subset without external dependencies.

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

Use `TransportAdapter` to connect a game, `ActionSpec` to describe its commands, and `validateJson` to check their arguments. Use `parseActionMetadata` to validate action metadata supplied at discovery.

### Entry point

Implement `TransportAdapter` for a game transport or validate candidate command arguments against `JsonObjectSchema` using `validateJson`. See [`src/index.ts`](src/index.ts) for all exported symbols.

```ts
import { validateJson, type ActionSemantics, type ActionSpec, type JsonObject } from '@game-agent/contracts'

const spec: ActionSpec = {
  name: 'harvest',
  description: 'Harvest a mature plot',
  parameters: { type: 'object', properties: { plot: { type: 'integer', minimum: 1 } }, required: ['plot'], additionalProperties: false },
  consumesResources: false,
}

const violations = validateJson(spec.parameters, { plot: 0 } as JsonObject)
// [{ path: '$.plot', message: 'must be >= 1' }]
```

On a match, `validateJson` returns an empty array. Otherwise it returns a list of `JsonViolation` items with a `path` starting at `'$'` by default and a `message` explaining the violation.

### Report changing visibility

Use `RawSnapshot.mode` of `full` (default) to replace the visible world. A `patch` replaces each supplied top-level field as a unit, including a nested object. Omitted fields keep their previous timestamps. `removed: [{ view, field }]` explicitly removes a field even if supplied in the same read. JSON `null` is a value. Keep `takenAt`, event times and expiration policies on the same clock.

An adapter can implement `exportEventCheckpoint` and `restoreEventCheckpoint` together. Bind the cursor to one account and report `gap: true` if the server cannot provide continuous history. Clear the flag in `acknowledgeEventGap` after the runtime has reconciled and refreshed. Set `canQueryCommand: false` when a shared adapter has no configured status endpoint. Put a public stable identity in `PlayerText.speakerRef` only when the receiving player can see it.

### Describe action semantics

A game can attach a static `ActionSemantics` object to `ActionSpec.semantics`. All fields are optional. The game chooses the view, field, resource, group, and event names.

```ts
const semantics = {
  preconditions: [{ view: 'panel', field: 'ready', op: 'eq', value: true }],
  costs: [{ resource: 'units', amount: 1 }],
  effects: [{ view: 'panel', field: 'count', op: 'delta', value: 1 }],
  expectedDurationMs: 500, exclusiveGroup: 'slot',
  completion: 'deferred', completionEvents: ['task.finished'],
} satisfies ActionSemantics
```

The [gateway](../gateway/README.md) checks all `preconditions` against visible fields using strict equality (`eq`) or numeric comparisons (`gte`, `lte`). Actions with the same `exclusiveGroup` share one slot per agent.

For planning, `costs` lists nonnegative amounts. Each entry in `effects` predicts a new value (`set`) or a numeric change (`delta`). The game can specify `expectedDurationMs`, a `completion` mode (`immediate`, `deferred`, or `either`), and possible `completionEvents`. Only a confirmed `succeeded` state in `ActionFeedback` establishes success. When available, `origin` identifies the one-based turn and call, and `intentId` links the command to its ledger entry.

For MCP discovery, `tools/list` carries `{ semantics, consumesResources, tags? }` in `_meta[MCP_ACTION_META_KEY]` (`game-agent/action`). Tools without this key remain valid. For a present key, `parseActionMetadata` rejects unknown fields and malformed values.

### Coordinate shared action costs

`ResourceCoordinator` is an optional port for action costs shared by several NPC runtimes. The egress gateway reserves normalized `ActionSemantics.costs` before sending an intent, renews held reservations while an intent is unresolved, commits only after `ActionFeedback.state` is `succeeded`, and releases after a confirmed failure or pre-send refusal. A coordinator implementation is responsible for atomicity and fencing. The contract does not define resource names, game economies, or a storage technology.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`game.ts` describes transport payloads. `agent.ts` defines the data that cognition receives after visibility checks, including action status and permitted result fields. `json.ts` validates argument schemas independently of the discovery metadata parser.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Exports contract types, protocol constants, and validators |
| [`src/action-semantics.ts`](src/action-semantics.ts) | `ActionSemantics`, `ActionMetadata`, `MCP_ACTION_META_KEY`, and `parseActionMetadata` |
| [`src/json.ts`](src/json.ts) | `JsonValue`, `JsonObject`, `JsonSchema`, `JsonObjectSchema`, `isJsonObject`, and `validateJson` |
| [`src/game.ts`](src/game.ts) | `TransportAdapter` port, `GameIntent`, `CommandReceipt`, `CommandStatus`, `RawGameEvent`, `RawSnapshot`, `ActionSpec` |
| [`src/agent.ts`](src/agent.ts) | `UntrustedText`, `AgentEvent`, `Observation`, `ProposalOrigin`, and `ActionFeedback` |
| [`src/resource-coordination.ts`](src/resource-coordination.ts) | `ResourceCoordinator`, reservation requests, fencing tokens, and availability views |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/protocol/`](../README.md) — group overview of the four boundary packages.
- [Protocol Subsystem](../../../docs/subsystems/protocol.md) — how gateways, inbox, and ledger operate on these types.
- [`@game-agent/gateway`](../gateway/README.md) — enforces `validateJson` on egress and converts raw payloads to `AgentEvent` and `Observation`.
- [`@game-agent/transport-mcp`](../../transport/transport-mcp/README.md) — MCP implementation of `TransportAdapter`.

-----

<a id="model-experience"></a>
## Model Experience

The decision runtime formats visible observations, player messages, action descriptions, and feedback for the model. This package defines their shapes.

#### KV Cache effect

This package has no direct KV Cache impact; keeping `ActionSpec` schemas stable allows downstream gateways and decision engines to preserve prompt tool prefixes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally small schema validator and static type boundary.

- **Minimal JSON Schema subset**: `validateJson` checks only `type`, `enum`, `minimum`, `maximum`, `items`, `properties`, `required`, and `additionalProperties`; keywords such as `oneOf`, `anyOf`, `pattern`, `minLength`, and `$ref` are ignored by design.
- **Visibility** depends on the filtering performed by `@game-agent/gateway`. Type declarations alone cannot prevent raw transport data from reaching cognition.
- **Finite numbers required**: `type: 'number'` and `'integer'` reject non-finite numbers (`NaN`, `Infinity`), matching JSON serialization limits.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
