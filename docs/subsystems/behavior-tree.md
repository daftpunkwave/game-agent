# Behavior Tree Subsystem

English | [中文](behavior-tree.zh.md)

[`@game-agent/behavior-tree`](../../packages/behavior/behavior-tree/README.md) implements validation, deterministic single-tick execution, blackboard storage, schedule math, and targeted JSON tree edits for `game-agent.tree/v1` documents.

## Boundaries and invariants

- **Cognition isolation**: Strictly no Node.js I/O imports. Time arrives exclusively through `TreeHost.now()`, actions and AI decisions run asynchronously through opaque handles (`startAction`, `startDecision`, `handleStatus`), and events are read through inbox cursor helpers (`currentCursor`, `countEventsAfter`).
- **Event-driven sleep**: `TreeRunner.tick()` computes `wakeAt` across active `cooldown`, `schedule`, and `wait-event` deadlines so the enclosing loop sleeps until the next event or timer boundary instead of busy-polling.
- **Persistent blackboard across edits**: Replacing or upgrading a tree (`TreeRunner` / `edit.ts` structural operations) preserves the `blackboard` map so ongoing operational counters survive template rollouts.

## Core modules

| File | Exports | Role |
|---|---|---|
| [`definition.ts`](../../packages/behavior/behavior-tree/src/definition.ts) | `TREE_FORMAT`, `NODE_TYPES`, `TreeDefinition`, `NodeDefinition`, `childrenOf`, `childPath` | Versioned JSON AST and structural path addressing (`root/0/1`) |
| [`validate.ts`](../../packages/behavior/behavior-tree/src/validate.ts) | `validateTreeDefinition`, `TreeValidation`, `TreeCatalogs`, `TreeProblem` | Schema validation with optional condition and action catalog checks |
| [`conditions.ts`](../../packages/behavior/behavior-tree/src/conditions.ts) | `ConditionRegistry` | Pure predicate registry with built-in `always`, `blackboard.*` checks |
| [`schedule.ts`](../../packages/behavior/behavior-tree/src/schedule.ts) | `isWithinWindows`, `nextWindowBoundary` | Midnight-spanning daily `HH:MM` window arithmetic with fixed UTC offsets |
| [`runner.ts`](../../packages/behavior/behavior-tree/src/runner.ts) | `TreeRunner`, `TreeHost`, `TickResult`, `HandleStatus`, `LeafOutcome` | Deterministic tick evaluator with `$blackboard` arg interpolation and `store` write-back |
| [`edit.ts`](../../packages/behavior/behavior-tree/src/edit.ts) | Structural patch helpers and node listing | Targeted node inspection (`listNodes`) and immutable tree updates by node path |

See [Authoring behavior trees](../cookbook/authoring-behavior-trees.md) for JSON examples and node semantics.
