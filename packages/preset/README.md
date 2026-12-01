---
description: "The preset package group: declarative Agent capability presets (agent-preset), revision-isolated registry and session binding (agent-preset-registry), and scoped persona prompt rows (persona)."
kind: "package-group"
---

# preset/ — Agent Presets and Scoped Personas

English | [中文](README.zh.md)

## Summary

The `preset/` group manages named Agent capability sets declared in Kernel YAML. `@game-agent/agent-preset` declares preset plugin rows without eager evaluation, `@game-agent/agent-preset-registry` mounts isolated revisions and binds sessions before their first turn, and `@game-agent/persona` contributes scoped system-prompt prefix and suffix overrides. Use this group when deployments offer selectable tool and prompt profiles such as `standard` or `ptc`. Services inside a preset must stay isolated rather than leaking into the root realm.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three packages separate preset YAML declaration, revision-isolated mounting, and composable persona prompt sections:

| Package | Service / Plugin | Role |
|---|---|---|
| [`agent-preset/`](agent-preset/README.md) | `AgentPreset` (`EntryGroup.key`) | Declares a preset definition row in Kernel YAML and registers it with `ctx.agentPresets` |
| [`agent-preset-registry/`](agent-preset-registry/README.md) | `ctx.agentPresets` (`AgentPresetRegistry`) | Mounts isolated preset revisions, serves `list`/`read`/`select` remotes, and records `agentPreset` projections |
| [`persona/`](persona/README.md) | `persona` (`apply`) | Registers scoped `deployment:persona-prefix` and `deployment:persona-suffix` prompt sections |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — summarizes how `preset/` cooperates with session projections and subagents.
- [Core Subsystem](../../docs/subsystems/core.md) — describes `ctx.agents`, `ctx.tools`, `ctx.systemPrompt`, and `Scope` isolation.
- [Kernel Primer](../../docs/kernel-primer.md) — explains `EntryGroup`, `Service`, and fiber disposal.

<a id="dev-note"></a>
## Dev Note

None.
