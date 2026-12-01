# Authoring Behavior Trees

English | [中文](authoring-behavior-trees.zh.md)

Every **game-agent** behavior tree is a plain JSON document conforming to `game-agent.tree/v1` (`@game-agent/behavior-tree`). Keep deterministic rules above bounded `decision` leaves so the LLM is invoked only when rules defer to judgment.

## 1. Document envelope

A tree requires `format` (`"game-agent.tree/v1"`), a non-empty `id`, a positive integer `version`, and a `root` node (`title` and `description` are optional). Every node has a stable structural path (`root`, `root/0`, `root/0/1`) used in diagnostics, traces, and node-level edits.

## 2. Node catalog

| Category | Node `type` | Semantics |
|---|---|---|
| Composite | `sequence` | Evaluates `children` left-to-right until one returns `failure` or `running` |
| Composite | `selector` | Evaluates `children` left-to-right until one returns `success` or `running` |
| Composite | `parallel` | Evaluates all `children` each tick; succeeds when at least `successThreshold` succeed |
| Decorator | `inverter` | Swaps `success` and `failure` returned by `child` |
| Decorator | `cooldown` | Returns `failure` for `ms` milliseconds after `child` last succeeded |
| Decorator | `schedule` | Runs `child` only inside `windows` (`HH:MM` arrays) adjusted by `utcOffsetMinutes` (`-840..840`) |
| Leaf | `condition` | Evaluates registered predicate `check` with optional `args` |
| Leaf | `action` | Executes game command `action` with `args` (supports `{ "$blackboard": "key" }` interpolation) and optional `store` key |
| Leaf | `decision` | Triggers `DecisionEngine` with `purpose`, non-empty `tools` whitelist, `maxProposals`, `timeoutMs`, and optional `store` key |
| Leaf | `wait-event` | Pauses cleanly until an inbox event matching `eventType` arrives or `timeoutMs` elapses |
| Leaf | `set` | Writes `value` into blackboard `key` and returns `success` |

## 3. Built-in condition predicates

`ConditionRegistry.withBuiltins()` provides five pure blackboard predicates before game plugins register domain checks:

- `always`: always returns `true`.
- `blackboard.exists`: returns `true` when `args.key` exists on the blackboard.
- `blackboard.equals`: compares `blackboard.get(args.key)` against `args.value`.
- `blackboard.atLeast`: checks `blackboard.get(args.key) >= args.value` for finite numbers.
- `blackboard.atLeastKey`: checks `blackboard.get(args.key) >= blackboard.get(args.minKey)` for finite numbers.

## 4. Validate and simulate locally

Always validate structure and inspect paths before running live agents or publishing to a fleet:

```sh
pnpm game-agent tree validate path/to/tree.json
pnpm game-agent tree outline path/to/tree.json
pnpm game-agent simulate --tree examples/simulated-farm/tree.json --hours 8 --step-minutes 5 --category decision,settlement
```

[`examples/simulated-farm/tree.json`](../../examples/simulated-farm/tree.json) demonstrates combining `schedule`, `selector`, `sequence`, `condition`, `cooldown`, `action`, and a rate-limited `decision` fallback.
