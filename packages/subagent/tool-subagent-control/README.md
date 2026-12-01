---
description: "Model-facing subagent inspection, messaging, inbox wait, and interrupt tools (send_message, list_agents, wait_agent, interrupt_agent)."
kind: "package-reference"
---

# @game-agent/tool-subagent-control

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-subagent-control` registers interactive coordination tools over [`ctx.subagents`](../subagent/README.md) (`inject = ['tools', 'subagents', 'agents', 'systemPrompt']`). It exposes `send_message` to deliver prompts into active or idle child agents, `list_agents` (`src/list-agents.ts`) to inspect the caller's descendant subagent tree, `wait_agent` (`src/wait-agent.ts`) to await incoming messages cleanly, and optionally `interrupt_agent` (enabled by default via `Config.interrupt`).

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

Mount `@game-agent/tool-subagent-control` alongside `@game-agent/tool-subagent` whenever models supervise long-running or continuable children across turns. Set `interrupt: false` to withhold `interrupt_agent` while still allowing the host service API to interrupt children directly.

### Minimal configuration

`@game-agent/tool-subagent-control` (`name = 'tool-subagent-control'`) defines `interrupt` (default `true`) in [`src/index.ts`](src/index.ts):

```yaml
- id: tool-subagent-control
  name: '@game-agent/tool-subagent-control'
  config:
    interrupt: true
```

| Field | Default | Purpose |
|---|---|---|
| `interrupt` | `true` | Registers `interrupt_agent` in `ctx.tools` (`false` omits the tool cleanly) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

These control tools are thin schema/presentation wrappers: cold resume, cross-agent residency, inbox delivery, and interrupt authorization all live inside `@game-agent/subagent` (`ctx.subagents`). `list_agents` walks durable descendant catalogs through `registerListAgents`, `wait_agent` parks cleanly via `registerWaitAgent`, and `send_message` hands messages directly to `ctx.subagents.sendMessage`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'tool-subagent-control'`), `Config`, `send_message`, conditional `interrupt_agent` |
| [`src/list-agents.ts`](src/list-agents.ts) | `registerListAgents` discovering caller subagent hierarchy |
| [`src/wait-agent.ts`](src/wait-agent.ts) | `registerWaitAgent` inbox waiting tool |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`subagent/`](../README.md) — group overview of providers and delegation tools.
- [`@game-agent/subagent`](../subagent/README.md) — owns child lifecycle routing, cold resume, and interrupt enforcement.
- [`@game-agent/tool-subagent`](../tool-subagent/README.md) — companion tool for creating new child runs.

-----

<a id="model-experience"></a>
## Model Experience

### Subagent control tool suite (`send_message`, `list_agents`, `wait_agent`, `interrupt_agent`)

#### What the model sees

The model sees `send_message`, `list_agents`, `wait_agent`, and (when `interrupt: true`) `interrupt_agent` in `ctx.tools`, receiving delivery confirmations, descendant listings, or waiting outcomes as structured JSON results.

#### Token effect

Contributes three or four compact tool definitions (~350-450 tokens combined) to the offered tool catalog and concise structured tool outputs per supervision step.

#### KV Cache effect

Tool definitions are fixed at mount time (`interrupt: true | false`), leaving the tool schema prefix stable across turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Supervision scope and tool lifecycle obey parent-child boundaries:

- Tools can only inspect, message, or interrupt subagents belonging to the caller's own subagent tree; sibling or unrelated trees remain inaccessible.
- Requires `tools`, `subagents`, `agents`, and `systemPrompt` in the composed runtime.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
