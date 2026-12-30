# Behavior Tree Subsystem

English | [中文](behavior-tree.zh.md)

[`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.md) implements validation, deterministic single-tick execution, blackboard storage, schedule math, and targeted JSON tree edits for `game-agent.tree/v1` documents.

## Boundaries and invariants

- **Cognition isolation**: Strictly no Node.js I/O imports. Time arrives exclusively through `TreeHost.now()`, actions and AI decisions run asynchronously through opaque handles (`startAction`, `startDecision`, `handleStatus`), and events are read through inbox cursor helpers (`currentCursor`, `countEventsAfter`).
- **Event-driven sleep**. `TreeRunner.tick()` reports the earliest active `cooldown`, `schedule`, or `wait-event` deadline in `wakeAt`. It can also request another tick immediately when a priority task frees a slot.
- **Persistent blackboard across edits**: Replacing or upgrading a tree (`TreeRunner` / `edit.ts` structural operations) preserves the `blackboard` map so ongoing operational counters survive template rollouts.

## Priority scheduling

A `selector` resumes its running child. A `priority` node chooses tasks again on each tick. Only `task` nodes may appear directly under `priority`, and each wraps one subtree. See the [package example](../../packages/behavior/behavior-tree/README.md#priority-example) for a complete node.

1. **Admission.** The runner checks all `when` predicates before stepping any selected task. An unstarted task needs every predicate to pass. Omitting `when` makes it eligible unconditionally. Candidates without a slot must qualify again on the next tick. A change in the predicates leaves running and suspended tasks admitted.
2. **Selection.** Each node has `maxConcurrent` slots, defaulting to one. Tasks are interruptible by default. Running tasks marked `interruptible: false` keep their slots first. The remaining slots go to the highest integer priorities. Ties favor running tasks, then suspended tasks, then new tasks. Declaration order breaks any remaining ties.
3. **Suspension.** A displaced task keeps its `sequence` position, `parallel` results, and original `wait-event` cursor and deadline. A suspended wait can observe an event received during suspension. The host decides whether each asynchronous leaf keeps its handle.
4. **Completion.** A cycle starts when the parent enters `priority`. An empty initial selection fails. The node stays `running` while tasks run or wait for slots. Within a cycle, a finished task can start again only after the runner observes its admission conditions fail and then pass. When the cycle ends, any task failure makes the result `failure`. Otherwise the node returns `success`.

The optional `TreeHost.onTask` hook reports `started`, `suspended`, `resumed`, `success`, and `failure` transitions. During suspension, `interruptHandle(handle, 'suspend')` returns `'retain'` to resume polling or `'restart'` to start the leaf again on resume. Hosts without the hook retain suspended handles. When the runner discards a subtree it calls `interruptHandle(handle, 'discard')` for each outstanding handle and drops local state regardless of the return value.

Hosts can cancel a model request or a command known to be unsent before allowing a restart. A command that has already left the client remains subject to settlement. Suspending its task does not recall it or authorize a resend.

## Core modules

| File | Exports | Role |
|---|---|---|
| [`definition.ts`](../../packages/behavior/behavior-tree/src/definition.ts) | `TREE_FORMAT`, `NODE_TYPES`, `TreeDefinition`, `NodeDefinition`, `PriorityNode`, `TaskNode`, `childrenOf`, `childPath` | Versioned JSON AST and structural path addressing (`root/0/1`) |
| [`validate.ts`](../../packages/behavior/behavior-tree/src/validate.ts) | `validateTreeDefinition`, `TreeValidation`, `TreeCatalogs`, `TreeProblem` | Schema validation with optional condition and action catalog checks |
| [`conditions.ts`](../../packages/behavior/behavior-tree/src/conditions.ts) | `ConditionRegistry` | Pure predicate registry with built-in `always`, `blackboard.*` checks |
| [`schedule.ts`](../../packages/behavior/behavior-tree/src/schedule.ts) | `isWithinWindows`, `nextWindowBoundary` | Midnight-spanning daily `HH:MM` window arithmetic with fixed UTC offsets |
| [`runner.ts`](../../packages/behavior/behavior-tree/src/runner.ts) | `TreeRunner`, `TreeHost`, `TickResult`, `HandleStatus`, `LeafOutcome` | Deterministic tick evaluator with `$blackboard` arg interpolation and `store` write-back |
| [`edit.ts`](../../packages/behavior/behavior-tree/src/edit.ts) | Structural patch helpers and node listing | Targeted node inspection (`listNodes`) and immutable tree updates by node path |

See [Authoring behavior trees](../cookbook/authoring-behavior-trees.md) for JSON examples and node semantics.
