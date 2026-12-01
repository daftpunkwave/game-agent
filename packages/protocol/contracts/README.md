---
description: "Shared game-to-agent vocabulary, TransportAdapter port, cropped cognition types, and lightweight JSON Schema subset validation."
kind: "package-library"
---

# @game-agent/contracts

English | [中文](README.zh.md)

## Summary

`@game-agent/contracts` defines the shared TypeScript contracts separating raw game transports from agent cognition, plus a pure `validateJson` helper. Transport adapters implement `TransportAdapter` and emit `RawGameEvent`, `RawSnapshot`, and `CommandReceipt` values, while behavior trees and decision engines consume only cropped `Observation`, `AgentEvent`, and `UntrustedText` records. Every workspace package may depend on it, and it depends on nothing. Only the documented `JsonSchema` subset is validated; unsupported JSON Schema keywords are ignored.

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

Import `@game-agent/contracts` when implementing a `TransportAdapter`, authoring visibility policies or gateway stages, validating `ActionSpec.parameters` with `validateJson`, or consuming cropped `Observation` / `AgentEvent` values in cognition modules. It exports types and a pure schema validator with zero kernel plugins or runtime state.

### Entry point

Implement `TransportAdapter` for a game transport or validate candidate command arguments against `JsonObjectSchema` using `validateJson`. See [`src/index.ts`](src/index.ts) for all exported symbols.

```ts
import { validateJson, type ActionSpec, type JsonObject } from '@game-agent/contracts'

const spec: ActionSpec = {
  name: 'harvest',
  description: 'Harvest a mature plot',
  parameters: { type: 'object', properties: { plot: { type: 'integer', minimum: 1 } }, required: ['plot'], additionalProperties: false },
  consumesResources: false,
}

const violations = validateJson(spec.parameters, { plot: 0 } as JsonObject)
// [{ path: '$.plot', message: 'must be >= 1' }]
```

`validateJson` returns an empty array when the JSON value conforms, or an array of `{ path, message }` `JsonViolation` items prefixed by `path` (default `'$'`); it never throws on schema mismatch.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Types are split across two trust zones: `game.ts` holds raw transport-side shapes (`GameIntent`, `CommandReceipt`, `CommandStatus`, `PlayerText`, `RawGameEvent`, `RawSnapshot`, `ActionSpec`, `TransportCapabilities`, `TransportAdapter`), while `agent.ts` holds post-ingress cognition shapes (`UntrustedText`, `AgentEvent`, `Observation`). `json.ts` defines JSON primitives (`JsonValue`, `JsonObject`), the `JsonSchema` subset, `isJsonObject`, and recursive `validateJson` checking.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Re-exports `json.ts` runtime helpers and type-only exports from `game.ts` and `agent.ts` |
| [`src/json.ts`](src/json.ts) | `JsonValue`, `JsonObject`, `JsonSchema`, `JsonObjectSchema`, `isJsonObject`, and `validateJson` |
| [`src/game.ts`](src/game.ts) | `TransportAdapter` port, `GameIntent`, `CommandReceipt`, `CommandStatus`, `RawGameEvent`, `RawSnapshot`, `ActionSpec` |
| [`src/agent.ts`](src/agent.ts) | Cognition-only `UntrustedText`, `AgentEvent`, and `Observation` contracts |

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

Indirectly, through `@game-agent/gateway` and downstream decision runtimes that materialize its `Observation`, `AgentEvent`, `UntrustedText`, and `ActionSpec` types into model inputs; this package executes no prompt formatting itself.

#### KV Cache effect

This package has no direct KV Cache impact; keeping `ActionSpec` schemas stable allows downstream gateways and decision engines to preserve prompt tool prefixes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally small schema validator and static type boundary.

- **Minimal JSON Schema subset**: `validateJson` checks only `type`, `enum`, `minimum`, `maximum`, `items`, `properties`, `required`, and `additionalProperties`; keywords such as `oneOf`, `anyOf`, `pattern`, `minLength`, and `$ref` are ignored by design.
- **No runtime enforcement of transport isolation**: `game.ts` and `agent.ts` are type-only modules; preventing raw game data from reaching cognition relies on `@game-agent/gateway` stages and `pnpm check:boundaries`.
- **Finite numbers required**: `type: 'number'` and `'integer'` reject non-finite numbers (`NaN`, `Infinity`), matching JSON serialization limits.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
