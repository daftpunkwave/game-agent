---
description: "Declarative Agent preset registry (ctx.agentPresets): mounts revision-isolated plugin subtrees, binds agents and child scopes, enforces blank-session switching, and exposes Typert Remote methods."
kind: "package-reference"
---

# @game-agent/agent-preset-registry

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-preset-registry` provides `ctx.agentPresets` (`AgentPresetRegistry`) to register, mount, inspect, and select declarative Agent capability presets. Each registered preset activates its child plugin list inside an isolated `Scope` revision (`Generation`), letting live Agents share one mounted tree and keep running on replaced revisions until disposed. Choose this package when a deployment offers selectable tool and prompt compositions across sessions or subagents. Sessions lock their preset once the first turn begins (`agent-preset/locked`), and preset services must stay inside isolated realms.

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

Mount `@game-agent/agent-preset-registry` to manage preset definitions declared via [`@game-agent/agent-preset`](../agent-preset/README.md), `ctx.agentPresets.register()`, or `npcPresets`. The registry binds newly created Agents and exposes the `agentPreset` session projection and Typert Remote endpoints (`list`, `read`, `select`, `tools`, `availableTools`).

### When to choose it

Choose `@game-agent/agent-preset-registry` whenever Agents select named compositions (`standard`, `ptc`, `minimal`, `kernel`, or custom presets) instead of sharing one flat global plugin stack. Import `@game-agent/agent-preset-registry/types` for client-safe `AgentPresetRoster`, `AgentPresetDocument`, `RemoteErrorDetailsMap`, and `SessionProjectionMap.agentPreset` types, or `@game-agent/agent-preset-registry/display` for `isBuiltInPreset` and `presetDisplayText`.

### Minimal configuration

Mount the registry with a required `default` preset identifier:

```yaml
- id: agent-presets
  name: '@game-agent/agent-preset-registry'
  config:
    default: standard
```

| Field | Type | Default | Description |
|---|---|---|---|
| `default` | `string` | Required | Deployment fallback preset id used when a caller omits a preset |
| `selectedDefault` | `Volatile<string \| undefined>` | `undefined` | Optional user-selected default overriding `default` via `defaultId` |
| `npcPresets` | `Volatile<Record<string, NpcPresetProfile>>` | `{}` | Managed NPC definitions keyed by an `npc-` ID |

In the Web profile, create a preset in **Settings → Agent presets** for either one NPC or a class of NPCs. Set the objective, persona, execution mode, and optional model, permission preset, and allowed tools. Applying a different NPC preset starts a fresh session with its own model and permission selection. An explicit empty tool list grants no end capabilities. `availableTools(preset)` inspects the current retained scope without creating an Agent, applies scoped restrictions and shadowing, and releases the lease after reading. The result describes registered capabilities, not step-time admission or permission to execute. Omitting `model` inherits the Host selection; an explicit override must contain both provider and model identifiers.

<a id="composing-a-child-agent"></a>
### Composing a child agent

A newly created top-level Agent binds to a preset revision via `await ctx.agentPresets.mount(agentCtx, presetId)`, whereas a child Agent or subagent inherits its parent's exact revision via `ctx.agentPresets.composeFrom(childCtx, parentCtx)` so both run identical tool and prompt definitions even if the preset definition has since reloaded. Deployments switching a blank session before turn 1 call `await ctx.agentPresets.select(agent, presetId)`, which appends `'agent-preset/selected'`, emits `tools/change`, and relays `'agent-preset/selected'` on the Kernel event bus.

See [`src/index.ts`](src/index.ts) for `AgentPresetRegistry`, [`src/types.ts`](src/types.ts) for Remote and Session declarations, and [`src/session.ts`](src/session.ts) for `agentPresetProjectionDefinition`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains revision reference counting, isolation enforcement, diagnostics, and projection folding; public APIs are covered in [Use this package](#use-this-package).

### Design concept

`AgentPresetRegistry` injects `['loader', 'sessionProjections', 'agents']`, registers `agentPresetProjectionDefinition` (`key: 'agentPreset'`, `stateVersion: 1`), and hides itself from generated settings pages when optional `settings` is present (`settings.configure({ auto: false }, ctx.fiber)`). Calling `register(definition)` creates a fresh `Scope` and mounts an in-memory `PresetTree extends EntryTree` via `mountPreset()`, verifying rows with `auditRows()` and checking `leakedServices()` so root-realm leaks (`Preset services require isolate realms: ...`) or failing rows mark the preset `broken` without aborting host boot. Each retained `Generation` tracks an active `users` counter across `mount()`, `composeFrom()`, and `acquireScope()` leases, disposing the underlying scope only after retirement and zero remaining users.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentPresetRegistry` service, Remote endpoints, and lifecycle binding |
| [`src/definition.ts`](src/definition.ts) | `PresetDefinition` type and `entryListProblem()` recursive YAML entry validation |
| [`src/preset.ts`](src/preset.ts) | `AgentPreset` summary shape and `Config` interface |
| [`src/npc-profile.ts`](src/npc-profile.ts) | Managed NPC profile schema and scoped prompt and tool policy |
| [`src/mount.ts`](src/mount.ts) | `PresetTree`, `mountPreset()`, `auditRows()`, `leakedServices()`, and `serviceForMount()` |
| [`src/session.ts`](src/session.ts) | `agentPresetProjectionDefinition` (`agentPreset` projection) and `'agent-preset/selected'` event type |
| [`src/composition-inventory.ts`](src/composition-inventory.ts) | `definitionComposition()`, `mountedCompositionRows()`, and `activeCompositionModules()` |
| [`src/display.ts`](src/display.ts) | Pure `isBuiltInPreset()` and `presetDisplayText()` locale resolution for built-in presets |
| [`src/types.ts`](src/types.ts) | Client-safe roster/document payloads, `RemoteErrorDetailsMap`, and `agent-preset/selected` event |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/agent-preset`](../agent-preset/README.md) — declarative YAML entry plugin registering `PresetDefinition` rows.
- [`@game-agent/scope`](../../core/scope/README.md) — scope hierarchy and parent binding used to isolate preset revisions.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — projection registry hosting `agentPresetProjectionDefinition`.
- [`@game-agent/subagent`](../../subagent/subagent/README.md) — consumes `agentPresets` and `agentPreset` session logs when restoring child compositions.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the scoped tools and prompt sections mounted by each preset revision and by freezing the selected preset once conversation turns begin.

#### KV Cache effect

Preserves KV Cache across turns because `select()` rejects switches with `agent-preset/locked` once a session starts (`openTurnStartSeq !== null || lastTurn > 0`), ensuring tool schemas and system-prompt contributions stay invariant for the rest of the session.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified runtime constraints of `@game-agent/agent-preset-registry`:

- Isolate realm requirement: `mountPreset()` rejects any preset whose child plugin provides a service into the root realm (`Preset services require isolate realms: ...`).
- Blank-session switching window: `select()` supports ordinary presets before the first turn. Changing to or from a managed NPC preset requires a new session.
- Read-only in-memory `PresetTree`: `PresetTree.commit` is a no-op; `readDocument()` exports YAML for inspection, while persistent preset edits require the profile configuration editor.
- Re-audit settlement constraint: `diagnostic()` awaits `this.owner.loader.await()` whenever rows are pending, so callers must not inspect diagnostics synchronously inside a Host Loader row's own activation.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
