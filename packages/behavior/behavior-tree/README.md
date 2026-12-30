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
import { ConditionRegistry, TreeRunner, validateTreeDefinition } from '@game-agent/behavior-tree'

const conditions = ConditionRegistry.withBuiltins()
const validation = validateTreeDefinition(rawTree, { conditions: conditions.names() })
if (!validation.ok) {
  throw new Error(validation.problems.map((p) => `${p.path}: ${p.message}`).join('\n'))
}

const runner = new TreeRunner(validation.tree, host, conditions)
const result = runner.tick() // { status: 'running' | 'success' | 'failure', visited, wakeAt? }
```

On invalid input, `validateTreeDefinition` returns `{ ok: false, problems }` with every node-path error (`root/0/...`) rather than throwing; `TreeRunner.tick()` catches predicate or `TreeHost` start errors and turns them into leaf failures reported through `onLeaf`.

<a id="priority-example"></a>
### Prioritize tasks

Use a `priority` node when urgent work needs to interrupt a running branch. Place the following node in a tree's `root`. The host supplies an `acknowledge` action and updates the `urgent` blackboard flag.

```json
{
  "type": "priority",
  "maxConcurrent": 1,
  "children": [
    {
      "type": "task",
      "priority": 100,
      "when": [{ "check": "blackboard.equals", "args": { "key": "urgent", "value": true } }],
      "child": { "type": "action", "action": "acknowledge" }
    },
    {
      "type": "task",
      "priority": 0,
      "child": { "type": "wait-event", "eventType": "ready", "timeoutMs": 30000 }
    }
  ]
}
```

With `urgent` initially false, the second task waits for `ready`. Setting the flag to true lets the first task take the slot on the next tick. After the action completes, the wait resumes with its original cursor and deadline. A continuously true flag cannot retrigger the action during that cycle.

Use a nonempty array of `task` children. Each needs a safe integer `priority` and one `child`. Optional `when` holds one or more predicates, each with a `check` and optional `args`. Set `maxConcurrent` from one to the number of tasks (default one). Set `interruptible: false` on a task to protect its slot once running. See the [behavior tree subsystem](../../../docs/subsystems/behavior-tree.md) for tie-breaking, completion, and host interruption rules.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`TreeRunner` evaluates the tree synchronously from `root` each tick. It tracks composite progress and asynchronous handles by node path. The host starts actions and decisions, reports progress through `handleStatus`, and can implement `interruptHandle` to control what happens to pending work on suspension or removal.

`TreeRunner.checkpoint()` captures the tree identity, definition signature, local blackboard, composite progress, event waits, and cooldown deadlines in JSON-safe data. `restore()` requires the same tree id, version, and definition signature. Process-local action and decision handles are omitted because the runtime protects their ledger intents instead of serializing opaque handles. A confirmed successful handle result may be retained as a value so the completed leaf is not replayed after a clean checkpoint. Failed or cancelled handles are evaluated again by the replacement runtime.

`TickResult.wakeAt` reports the earliest requested wake-up for a schedule boundary, cooldown, event timeout, or newly available task slot. An `action` reads `{ "$blackboard": "key" }` arguments from the shared blackboard. A successful leaf with `store` writes its output there.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting definitions, conditions, schedule, editing, validation, and runner |
| [`src/definition.ts`](src/definition.ts) | `TREE_FORMAT` (`game-agent.tree/v1`), `NODE_TYPES`, `TreeDefinition`, `PriorityNode`, `TaskNode`, `ROOT_PATH`, `childPath`, `childrenOf` |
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
- **Process-local handles**: A checkpoint restores deterministic node state, but an action or decision handle that was running during a process exit cannot be resumed as an object. The runtime keeps its outstanding intent in the ledger and reconciles it without blind replay.
- **Single-argument `$blackboard` lookup**: `resolveArgs` substitutes `{ "$blackboard": "<key>" }` only when the object contains that single key and throws `MISSING_BLACKBOARD_KEY` if the key is unset, failing the leaf node.
- **Unvalidated edits**: `replaceNode`, `insertChild`, and `removeNode` in `edit.ts` increment `version` without running `validateTreeDefinition`; callers must validate before publishing or executing edited trees.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
