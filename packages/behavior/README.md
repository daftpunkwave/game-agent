---
description: "The behavior package group: agent-side behavior tree schema, validation, editing, scheduling, and deterministic tick execution under packages/behavior/."
kind: "package-group"
---

# behavior/ — Agent-Side Behavior Trees

English | [中文](README.zh.md)

## Summary

The `behavior` package group owns the agent-side `game-agent.tree/v1` behavior tree definition, validation, immutable editing, condition registry, daily schedule math, and deterministic tick runner. Callers use it to author reactive rule trees with bounded AI decision nodes and blackboards without coupling to game transports or model SDKs. Because `behavior` is a cognition group, `pnpm check:boundaries` forbids Node.js I/O imports here; all clock reads, inbox checks, actions, and decisions flow through `TreeHost`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

This group contains the single package that defines and executes `game-agent.tree/v1` behavior trees.

| Package | Kind | Role |
|---|---|---|
| [`behavior-tree/`](behavior-tree/README.md) | `package-library` | Versioned `game-agent.tree/v1` JSON AST, validator, immutable edits, `ConditionRegistry`, schedule windows, and `TreeRunner` |

<a id="related-documentation"></a>
## Related documentation

- [Behavior Tree Subsystem](../../docs/subsystems/behavior-tree.md) — cross-package invariants, boundaries, and core module inventory.
- [Authoring behavior trees](../../docs/cookbook/authoring-behavior-trees.md) — step-by-step JSON examples and node semantics.
- [Architecture](../../docs/architecture.md) — how behavior trees connect to `IngressGateway`, `EgressGateway`, and `DecisionEngine`.

<a id="dev-note"></a>
## Dev Note

None.
