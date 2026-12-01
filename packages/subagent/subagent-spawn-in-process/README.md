---
description: "In-process spawn SubagentProvider starting each delegated child as a fresh Agent on ctx.agents with its own session."
kind: "package-reference"
---

# @game-agent/subagent-spawn-in-process

English | [中文](README.zh.md)

## Summary

`@game-agent/subagent-spawn-in-process` registers an in-process `spawn` `SubagentProvider` onto [`ctx.subagents`](../subagent/README.md) (`inject = ['subagents']`). Each child starts on the same kernel runtime as a fresh `Agent` with its own session, system prompt, and optional preset configuration (`prepareContinuable`), isolating exploratory tasks from parent message history.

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

Mount `@game-agent/subagent-spawn-in-process` as the primary delegation backend when subtasks need clean context windows or independent agent presets (`@game-agent/tool-subagent`). Use `@game-agent/subagent-fork-in-process` when inheriting parent history is required.

### Minimal configuration

`@game-agent/subagent-spawn-in-process` registers under `providerName` (default `'spawn'`) in [`src/index.ts`](src/index.ts):

```yaml
- id: subagent-spawn-in-process
  name: '@game-agent/subagent-spawn-in-process'
  config:
    providerName: spawn
```

| Field | Default | Purpose |
|---|---|---|
| `providerName` | `'spawn'` | Registry provider name bound on `ctx.subagents` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Calling `apply` validates `providerName` and registers the `spawn` provider inside `ctx.effect` so unloading cleanly withdraws it. Each invocation allocates a fresh session/agent through `ctx.agents`, applies inherited parent policy or selected agent preset composition (`@game-agent/subagent`), and supports continuable multi-turn messaging via `prepareContinuable`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'subagent-spawn-in-process'`), `Config` (`providerName`), `spawn` registration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`subagent/`](../README.md) — group overview of delegation providers and control tools.
- [`@game-agent/subagent`](../subagent/README.md) — `ctx.subagents` service seam and lifecycle manager.
- [`@game-agent/subagent-fork-in-process`](../subagent-fork-in-process/README.md) — sibling provider seeding children from parent session prefixes.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, because spawned child agents start with clean task-specific sessions rather than the parent's prior turns, keeping delegated subagent token budgets small while returning structured outputs to parents.

#### KV Cache effect

Freshly spawned children initialize independent system and conversation prefixes on their first turn without invalidating the parent agent's live KV Cache.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

In-process spawning shares process lifetime and kernel registry access with the host:

- Child runs live in the parent Node.js process and stop if the host shuts down.
- Requires `@game-agent/subagent` (`ctx.subagents`) and `@game-agent/agent` (`ctx.agents`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
