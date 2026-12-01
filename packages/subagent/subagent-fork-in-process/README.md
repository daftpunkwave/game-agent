---
description: "In-process fork SubagentProvider seeding delegated child agents with a prefix of the parent's session log."
kind: "package-reference"
---

# @game-agent/subagent-fork-in-process

English | [中文](README.zh.md)

## Summary

`@game-agent/subagent-fork-in-process` registers an in-process `fork` `SubagentProvider` onto [`ctx.subagents`](../subagent/README.md) (`inject = ['subagents']`). Each child starts on the same kernel runtime seeded with a prefix of the parent agent's session log (`prepareContinuable`), allowing branched subtasks to inherit prior context cleanly while writing isolated subsequent turns.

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

Mount `@game-agent/subagent-fork-in-process` when delegated child tasks need full prior conversation history from the parent turn (for example parallel exploration branches). Choose `@game-agent/subagent-spawn-in-process` instead when a clean context with only explicit task instructions is desired.

### Minimal configuration

`@game-agent/subagent-fork-in-process` registers under `providerName` (default `'fork'`) in [`src/index.ts`](src/index.ts):

```yaml
- id: subagent-fork-in-process
  name: '@game-agent/subagent-fork-in-process'
  config:
    providerName: fork
```

| Field | Default | Purpose |
|---|---|---|
| `providerName` | `'fork'` | Registry provider name bound on `ctx.subagents` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`apply` validates `Config` and registers the provider onto `ctx.subagents` under `ctx.effect` lifecycle management. When invoked, it creates a child `Agent` via `ctx.agents` initialized with a session fork point from the parent's durable log (`prepareContinuable`), sharing parent policy inheritance through `@game-agent/subagent`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'subagent-fork-in-process'`), `Config` (`providerName`), `fork` provider registration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`subagent/`](../README.md) — group overview of delegation providers and tools.
- [`@game-agent/subagent`](../subagent/README.md) — `ctx.subagents` manager, depth caps, and catalogs.
- [`@game-agent/subagent-spawn-in-process`](../subagent-spawn-in-process/README.md) — sibling provider creating fresh unseeded child sessions.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, because forked child agents inherit the parent's conversation prefix cleanly when executed, letting downstream `@game-agent/tool-subagent` delegations reuse prior turns without re-explaining background files; this provider adds no prompt sections or tools directly.

#### KV Cache effect

Seeding forked children with the exact byte prefix of the parent's history (when sharing the same model route and tool schema) enables high KV Cache prefix reuse across sibling branches.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

In-process forking shares host lifetime and memory constraints with the parent process:

- Children execute inside the same Node.js process as the parent and terminate when the host exits.
- Requires `@game-agent/subagent` (`ctx.subagents`), `@game-agent/agent`, and `@game-agent/session` with fork support.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
