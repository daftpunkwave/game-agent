---
description: "Fixture helpers for defining and executing individual tool contracts in Vitest unit tests."
kind: "package-library"
---

# @game-agent/tool-testkit

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-testkit` exports `defineContentToolFixture`, `executeToolFixture`, and `executeModelToolFixture` for invoking registered tools and content fixtures directly in Vitest without assembling an agent turn loop. Tool packages use it to assert schema validation, tool outputs, and model-formatted tool results in isolation.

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

Choose `@game-agent/tool-testkit` when testing an individual tool implementation or model-facing tool result formatter; use `@game-agent/agent-loop-testkit` when verifying multi-step loop scheduling across turns.

### Entry point

Define a fixture with `defineContentToolFixture` and run assertions through `executeToolFixture` or `executeModelToolFixture`; see [`src/index.ts`](src/index.ts) for fixture signatures.

```ts
import {
  defineContentToolFixture,
  executeToolFixture,
  executeModelToolFixture,
} from '@game-agent/tool-testkit'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

All fixture builders and execution helpers live in [`src/index.ts`](src/index.ts), delegating tool validation and execution to `@game-agent/tools`.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Exports `defineContentToolFixture`, `executeToolFixture`, and `executeModelToolFixture` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Core Tools Package](../../core/tools/README.md) — tool contracts and registry under test.
- [Agent Loop Testkit Package](../agent-loop-testkit/README.md) — multi-turn loop stub harness.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/tool-testkit` executes tools directly inside unit tests to verify outputs before prompt assembly.

#### KV Cache effect

Unit-level fixture calls run outside inference and consume no model tokens or KV cache entries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Designed for isolated tool tests; full turn ordering, cancellation, and inbox delivery require `@game-agent/agent-loop-testkit`.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
