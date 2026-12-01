---
description: "Default model selection service (@game-agent/agent-default-model): stores volatile provider, model, and reasoningEffort defaults in ctx.agentDefaultModel for new Agents."
kind: "package-reference"
---

# @game-agent/agent-default-model

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-default-model` provides `ctx.agentDefaultModel` (`AgentDefaultModelConfig`), holding the shared volatile fallback model selection (`provider`, `model`, and optional `reasoningEffort`) used when an Agent is created without an explicit session-specific model. Callers read `currentSelection()` synchronously and persist updated defaults sequentially through `saveSelection()` when `@game-agent/config-editor` is mounted. Choose this package whenever CLI, host, or UI entry points share a single configurable default model across Agents. All three config fields use `.volatile()`, so updates apply live without remounting the plugin.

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

Mount `@game-agent/agent-default-model` once in a deployment configuration with required `provider` and `model` fields to populate `ctx.agentDefaultModel`.

### When to choose it

Choose `@game-agent/agent-default-model` when multiple agent entry points (CLI, web UI, subagents) need one shared default `ModelSelection` backed by volatile config and optional `configEditor` persistence. If every agent entry explicitly pins its model in `@game-agent/agent-loop` config, this service is optional.

### Minimal configuration

Configure `provider`, `model`, and optional `reasoningEffort` in Kernel YAML:

```yaml
- id: agent-default-model
  name: '@game-agent/agent-default-model'
  config:
    provider: openai
    model: gpt-4o
    reasoningEffort: medium
```

| Field | Type | Default | Description |
|---|---|---|---|
| `provider` | `Volatile<string>` | Required | Registered LLM provider route id |
| `model` | `Volatile<string>` | Required | Provider-owned model identifier |
| `reasoningEffort` | `Volatile<string \| undefined>` | `undefined` | Optional reasoning effort id (`ReasoningEffortId`); omission follows the provider default |

See [`src/index.ts`](src/index.ts) for `AgentDefaultModelConfig`, `Config`, `currentSelection()`, and `saveSelection()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how volatile reads and serialized config writes work; configuration is covered in [Use this package](#use-this-package).

### Design concept

`AgentDefaultModelConfig` registers as `ctx.agentDefaultModel` (`Service`) and declares all three `Config` properties as `.volatile()`, so `@game-agent/kernel-loader` commits runtime changes without restarting the fiber. `currentSelection()` reads `.get()` on each volatile reference and projects a detached `ModelSelection` object. `saveSelection(next)` chains onto an internal `saves` promise queue (`this.saves`) and writes via `this.ctx.get('configEditor')?.edit(this.ownerContext.fiber.entry, () => config)`, returning early if either `fiber.entry` or `configEditor` is absent. When `@game-agent/settings` is present, it also calls `settings.configure({ auto: false }, ownerContext.fiber)`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AgentDefaultModelConfig` (`ctx.agentDefaultModel`), `Config` schema, `currentSelection()`, and `saveSelection()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/agent`](../agent/README.md) — defines `ModelSelection` consumed from `ctx.agentDefaultModel`.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — concrete agent factory that falls back to `ctx.agentDefaultModel` when no model is pinned.
- [`@game-agent/config-editor`](../../boot/config-editor/README.md) — optional persistence service used by `saveSelection()`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/agent-loop` and `@game-agent/llm`: `@game-agent/agent-default-model` injects no prompt text or tool schemas, but determines the default `provider`, `model`, and `reasoningEffort` selected for new sessions.

#### KV Cache effect

None directly; switching the default model mid-run only affects newly created agents or sessions without a persisted `modelSelection` unless an existing session explicitly calls `agent.model.set()`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect its configuration-backed storage model:

- **`saveSelection()` is a no-op without a loader entry or `configEditor`**: When mounted programmatically outside `@game-agent/kernel-loader` or without `@game-agent/config-editor`, `saveSelection()` returns immediately without persisting changes.
- **Requires `provider` and `model` at load time**: Both `provider` and `model` are `.required()` in `Config` and fail schema validation if omitted.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
