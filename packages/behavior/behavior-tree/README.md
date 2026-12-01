---
description: "Versioned game-agent.tree/v1 behavior tree format, validator, immutable path edits, ConditionRegistry, daily schedule math, and deterministic TreeRunner."
kind: "package-library"
---

# @game-agent/behavior-tree

English | [中文](README.zh.md)

## Summary

`@game-agent/behavior-tree` lets callers define, validate, edit, and tick `game-agent.tree/v1` behavior trees on the agent side. Runtime packages such as `@game-agent/agent-runtime`, fleet managers such as `@game-agent/fleet`, and `game-agent tree` CLI commands consume it to manage reactive logic and bounded AI `decision` nodes. Callers pass an untrusted JSON tree to `validateTreeDefinition` and step execution with `TreeRunner.tick()`. Because it is a cognition library, it never performs Node.js I/O and delegates time, events, actions, and decisions through `TreeHost`.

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

Use `@game-agent/behavior-tree` whenever you need to validate `game-agent.tree/v1` JSON documents, apply version-incrementing edits (`replaceNode`, `insertChild`, `removeNode`), evaluate daily active windows, or run tick-by-tick behavior trees inside an agent runtime or test suite. It is a pure library with no kernel plugin entry; kernel-hosted applications mount it indirectly through `@game-agent/agent-runtime` and `@game-agent/boot`.

### Entry point

Validate untrusted JSON with `validateTreeDefinition` (passing optional `TreeCatalogs` to verify `condition` and `action` names), build a `ConditionRegistry` via `ConditionRegistry.withBuiltins()`, and drive execution with `TreeRunner` over a `TreeHost` implementation. See [`src/index.ts`](src/index.ts) for all exported symbols.

```ts
import { ConditionRegistry, TreeRunner, validateTreeDefinition, type TreeHost } from '@game-agent/behavior-tree'

const validation = validateTreeDefinition(rawTree, { conditions: conditions.names() })
if (!validation.ok) {
  throw new Error(validation.problems.map((p) => `${p.path}: ${p.message}`).join('\n'))
}

const runner = new TreeRunner(validation.tree, host, ConditionRegistry.withBuiltins())
const result = runner.tick() // { status: 'running' | 'success' | 'failure', visited, wakeAt? }
```

On invalid input, `validateTreeDefinition` returns `{ ok: false, problems }` with every node-path error (`root/0/...`) rather than throwing; `TreeRunner.tick()` catches predicate or `TreeHost` start errors and turns them into leaf failures reported through `onLeaf`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`TreeRunner` evaluates 11 node types (`sequence`, `selector`, `parallel`, `inverter`, `cooldown`, `schedule`, `condition`, `action`, `decision`, `wait-event`, `set`) synchronously per tick from `root`. Long-running `action` and `decision` leaves launch work once via `TreeHost.startAction` / `TreeHost.startDecision`, keep an opaque handle in per-path `states`, and poll `TreeHost.handleStatus` on subsequent ticks. `schedule`, `cooldown`, and `wait-event` nodes call `noteWake` so `TickResult.wakeAt` reports the earliest timer-driven state transition without busy-polling. `action` arguments expand `{ "$blackboard": "key" }` placeholders from the runner's persistent `blackboard` map (which survives `replaceTree`, while running node state and cooldowns reset), and `store` writes settled outputs back to `blackboard`. `edit.ts` performs immutable updates addressed by `root/<index>/...` paths and increments `tree.version`, leaving semantic checks to `validateTreeDefinition`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting definitions, conditions, schedule, editing, validation, and runner |
| [`src/definition.ts`](src/definition.ts) | `TREE_FORMAT` (`game-agent.tree/v1`), 11 `NODE_TYPES`, `TreeDefinition`, `ROOT_PATH`, `childPath`, `childrenOf` |
| [`src/validate.ts`](src/validate.ts) | `validateTreeDefinition`, `TreeCatalogs`, and node-path `TreeProblem` diagnostics |
| [`src/conditions.ts`](src/conditions.ts) | `ConditionRegistry` with `always` and `blackboard.{exists,equals,atLeast,atLeastKey}` built-ins |
| [`src/schedule.ts`](src/schedule.ts) | Fixed-UTC-offset `isWithinWindows` and `nextWindowBoundary` arithmetic supporting midnight spans |
| [`src/edit.ts`](src/edit.ts) | Immutable path-addressed `nodeAt`, `replaceNode`, `insertChild`, `removeNode`, and `listNodes` |
| [`src/runner.ts`](src/runner.ts) | Synchronous `TreeRunner`, `TreeHost` port, `DecisionSpec`, `$blackboard` interpolation, and `wakeAt` tracking |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/behavior/`](../README.md) — group overview and cognition layer constraints.
- [Behavior Tree Subsystem](../../../docs/subsystems/behavior-tree.md) — subsystem invariants and host runtime wiring.
- [Authoring behavior trees](../../../docs/cookbook/authoring-behavior-trees.md) — complete JSON examples and condition recipes.
- [`@game-agent/contracts`](../../protocol/contracts/README.md) — shared `JsonObject`, `JsonValue`, and cognition contracts used by nodes.

-----

<a id="model-experience"></a>
## Model Experience

### `DecisionNode` and `blackboard` boundary

#### What the model sees

A `decision` leaf emits a bounded `DecisionSpec` (`purpose`, `tools`, `maxProposals`, `timeoutMs`) through `TreeHost.startDecision`; the downstream decision engine pairs that spec with sorted action schemas and cropped observations, while `action` / `decision` `store` outputs remain local to the runner's `blackboard` unless surfaced by the runtime.

#### Token effect

Keeping deterministic rules (`sequence`, `selector`, `condition`, `cooldown`, `schedule`) in the tree avoids LLM calls on routine ticks and restricts model invocations to explicit `decision` nodes with an explicit `tools` allowlist and `maxProposals` cap.

#### KV Cache effect

Passing static `DecisionSpec.purpose` and sorted `tools` strings per node keeps downstream decision prompts uniform across ticks; dynamic values stay in `$blackboard` substitutions inside `action` nodes rather than altering the tree's `decision` prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the deterministic single-tick execution and fixed-offset schedule model.

- **Fixed UTC offsets only**: `schedule.ts` uses an integer `utcOffsetMinutes` within `±840` (`validate.ts`); there is no IANA time-zone database or daylight-saving transition support.
- **State reset on tree replacement**: Calling `TreeRunner.replaceTree()` preserves `blackboard` entries but clears all in-flight node state maps and active `cooldown` timers because node paths (`root/0/...`) may shift; already-sent commands stay tracked by `IntentLedger`.
- **Single-argument `$blackboard` lookup**: `resolveArgs` substitutes `{ "$blackboard": "<key>" }` only when the object contains that single key and throws `MISSING_BLACKBOARD_KEY` if the key is unset, failing the leaf node.
- **Unvalidated edits**: `replaceNode`, `insertChild`, and `removeNode` in `edit.ts` increment `version` without running `validateTreeDefinition`; callers must validate before publishing or executing edited trees.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
