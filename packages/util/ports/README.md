---
description: "Dependency-injected side-effect ports for clocks, randomness, identifiers, and monotonic process generations, with production and deterministic implementations."
kind: "package-library"
---

# @game-agent/ports

English | [中文](README.zh.md)

## Summary

`@game-agent/ports` defines explicit side-effect ports for clocks, randomness, identifiers, and monotonic process generations. **game-agent** protocol, behavior, core, transport, fleet, and app packages receive these ports by dependency injection instead of calling globals. Production compositions use system implementations, while tests and accelerated simulations use deterministic implementations. `ProcessGenerationSource` remains ordered when the wall clock moves backward, and `GameAgentHost` accepts an external generation source for durable deployment fencing.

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

Use `@game-agent/ports` (consumed by `@game-agent/agent-runtime`, `@game-agent/fleet`, `@game-agent/gateway`, `@game-agent/intent-ledger`, `@game-agent/transport-mcp`, `@game-agent/transport-simulated`, `@game-agent/app`, and `@game-agent/cli`) whenever core algorithms need timestamps, random numbers, or generated IDs while remaining deterministically testable. It is a plain port-and-helper library with no kernel plugin interface.

### Entry point

Accept `Clock`, `Rng`, `IdSource`, or `MonotonicGenerationSource` in constructors, pass system implementations in production, and pass deterministic implementations in tests. Use `ProcessGenerationSource` when a process-local generation must survive wall-clock rollback. See [`src/index.ts`](src/index.ts) for exact contracts.

```ts
import { ManualClock, SeededRng, SequentialIds } from '@game-agent/ports'

const clock = new ManualClock(1_700_000_000_000)
const rng = new SeededRng(42)
const ids = new SequentialIds()

clock.advance(500) // clock.now() === 1_700_000_000_500
const sample = rng.next() // deterministic in [0, 1)
const id = ids.next('intent') // 'intent_1'
```

`ManualClock.advance` throws `RangeError` if given a negative or non-finite number; `SequentialIds` maintains an independent `1`-based counter per `prefix`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains the production and deterministic port implementations; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`systemClock`, `systemRng`, and `systemIds` delegate to `Date.now()`, `Math.random()`, and `node:crypto`'s `randomUUID()` (`${prefix}_${randomUUID()}`). `ProcessGenerationSource` stores one last generation per scope and returns the greater of the wall-clock candidate and the previous generation plus one. For deterministic execution, `ManualClock` holds a mutable epoch-millisecond number initialized to `start` (default `0`) and advances only via `advance(milliseconds)`. `SeededRng` coerces `seed` to an unsigned 32-bit integer (`seed >>> 0`) and advances using the mulberry32 generator scaled by `4294967296` into `[0, 1)`. `SequentialIds` tracks per-prefix counters in a `Map<string, number>`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Side-effect ports, system implementations, `ProcessGenerationSource`, and deterministic helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [Testing policy](../../../docs/testing.md) — how injected ports make simulation runs deterministic.
- [`@game-agent/gateway`](../../protocol/gateway/README.md) — protocol boundary injecting `Clock`, `Rng`, and `IdSource`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/ports` supplies runtime clock, randomness, and identifier ports with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/ports` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally minimal port surface:

- **Node.js `node:crypto` import in `systemIds`**: Importing the package invokes `import { randomUUID } from 'node:crypto'`, restricting direct import in non-Node environments without a polyfill.
- **32-bit PRNG state**: `SeededRng` uses a 32-bit mulberry32 state (`[0, 1)` output); it is designed for reproducible simulations and jitter, not cryptographic randomness.
- **Monotonic manual clock**: `ManualClock.advance` forbids negative offsets; callers cannot rewind time once advanced.
- **Process-local generation**: `systemGenerationSource` is monotonic only within one process. Deployments that need cross-host durability must inject a source backed by an authoritative coordination service.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
