---
description: "Model-facing subagent delegation tool (subagent) with configurable backend provider, presets, and optional child model selection."
kind: "package-reference"
---

# @game-agent/tool-subagent

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-subagent` registers the model-facing delegation tool (default `subagent`) backed by one configured provider on `ctx.subagents` (`inject = ['tools', 'subagents', 'systemPrompt']`). It validates preset allowlists (`agentPreset`, `allowedAgentPresets`), optional child model selection via `./model-selection-settings` (`SubagentModelSelectionConfig`), and delegation depth budgets, while rejecting removed legacy `persona` and `toolFilter` config fields at load time.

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

### When to choose it

Mount `@game-agent/tool-subagent` in compositions (such as `@game-agent/base`) where the model needs a delegation tool bound to a provider (`spawn`, `fork`). Multiple instances may be mounted if each specifies a distinct `toolName`.

### Minimal configuration

`@game-agent/tool-subagent` (`name = 'tool-subagent'`) requires `provider` and accepts optional preset/tool-naming config in [`src/index.ts`](src/index.ts) and [`src/preset-selection.ts`](src/preset-selection.ts):

```yaml
- id: tool-subagent
  name: '@game-agent/tool-subagent'
  config:
    provider: spawn
```

| Field | Default | Purpose |
|---|---|---|
| `provider` | (required) | Target `ctx.subagents` provider name (for example `spawn` or `fork`) |
| `toolName` | `'subagent'` | Unique model-facing tool name registered in `ctx.tools` |
| `agentPreset` | Inherits parent | Optional default independent agent preset (`spawn` only) |
| `allowedAgentPresets` | `undefined` | Optional non-empty allowlist exposing `agent_preset` choices to models |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Tool registration reacts cleanly to provider readiness on `ctx.subagents` while adapting its JSON Schema descriptions when preset or model-selection allowlists (`./model-selection-settings`, `model-selection.ts`, `list-models.ts`) are active. At invocation, it preflights any requested child route (`preflightChildLlmRoute`), validates preset choices through `SubagentPresetSelection`, and delegates managed execution to `ctx.subagents.startActivation(...)`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'tool-subagent'`), `Config`, and `subagent` tool registration |
| [`src/preset-selection.ts`](src/preset-selection.ts) | `SubagentPresetSelection` validating `agentPreset` / `allowedAgentPresets` |
| [`src/model-selection.ts`](src/model-selection.ts) | `AllowedModelRoute` normalization and `preflightChildLlmRoute` validation |
| [`src/model-selection-settings.ts`](src/model-selection-settings.ts) | `./model-selection-settings` (`ctx.subagentModelSelection`) opt-in settings service |
| [`src/list-models.ts`](src/list-models.ts) | `registerListSubagentModels` model-facing route discovery helper |
| [`src/model-selection-state.ts`](src/model-selection-state.ts) | Legacy session event type retention for child model selection |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`subagent/`](../README.md) — group overview of delegation providers and control tools.
- [`@game-agent/subagent`](../subagent/README.md) — underlying `ctx.subagents` orchestration seam.
- [`@game-agent/tool-subagent-control`](../tool-subagent-control/README.md) — sibling tools for messaging and interrupting continuable children.

-----

<a id="model-experience"></a>
## Model Experience

### Delegation tool schema (`toolName`)

#### What the model sees

Models see the configured delegation tool (default `subagent`) in `ctx.tools`, conditionally exposing `agent_preset` when `allowedAgentPresets` is configured and child model route fields when `ctx.subagentModelSelection` enables allowed routes.

#### Token effect

Adds one structured delegation schema (~200-350 tokens depending on preset/model descriptions) to the step tool list plus concise activation/result JSON outputs.

#### KV Cache effect

Tool descriptions update only when mounted providers, allowed presets, or `subagentModelSelection` settings change, keeping steady-state turns cache-friendly.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Config validation and runtime scoping enforce strict migration rules:

- Configuring removed `persona` or `toolFilter` fields throws at load (`tool-subagent: ... is no longer supported; configure persona and tool plugins in an Agent Preset`).
- Multiple mounted instances must each pick a unique `toolName` or `ctx.tools.register` rejects duplicates.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
