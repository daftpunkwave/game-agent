---
description: "The subagent package group: subagent delegation seam, in-process spawn and fork providers, and control tools."
kind: "package-group"
---

# subagent/ — Subagent Delegation and Control

English | [中文](README.zh.md)

## Summary

The `subagent` group provides parent-child agent delegation across **game-agent**. [`@game-agent/subagent`](subagent/README.md) defines `ctx.subagents` (`SubagentRuntime`), scoped lifecycle events, depth limits, structured output capture, and durable catalogs; [`@game-agent/subagent-spawn-in-process`](subagent-spawn-in-process/README.md) and [`@game-agent/subagent-fork-in-process`](subagent-fork-in-process/README.md) implement fresh and forked child engines; and [`tool-subagent`](tool-subagent/README.md) / [`tool-subagent-control`](tool-subagent-control/README.md) expose delegation to models.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Five plugins live directly under `packages/subagent/`:

| Package | Service Key / Provider | Role |
|---|---|---|
| [`subagent/`](subagent/README.md) | `ctx.subagents` | Delegation seam, activation manager, depth budgets, structured output, durable catalogs |
| [`subagent-spawn-in-process/`](subagent-spawn-in-process/README.md) | `spawn` provider | Runs each delegated child as a fresh in-process `Agent` with its own session |
| [`subagent-fork-in-process/`](subagent-fork-in-process/README.md) | `fork` provider | Runs each child seeded with a prefix of the parent's session log |
| [`tool-subagent/`](tool-subagent/README.md) | — | Model-facing delegation tool with model selection and agent presets support |
| [`tool-subagent-control/`](tool-subagent-control/README.md) | — | Model-facing child inspection, continuation messaging, and interrupt tools |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`preset/`](../preset/README.md) — agent presets applied by `tool-subagent`.
- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — subagents, jobs, and isolation boundaries.

<a id="dev-note"></a>
## Dev Note

None.
