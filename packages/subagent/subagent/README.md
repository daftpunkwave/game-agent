---
description: "Abstract subagent capability seam (ctx.subagents) managing named providers, delegation depth budgets, structured output, and durable catalogs."
kind: "package-reference"
---

# @game-agent/subagent

English | [中文](README.zh.md)

## Summary

`@game-agent/subagent` provides `SubagentRuntime` (`ctx.subagents`), the service seam decoupling delegation tools (`@game-agent/tool-subagent`) from concrete child execution backends (`spawn`, `fork`, or out-of-process providers). It enforces configurable concurrency (`maxActiveSubagents`, default `8`) and delegation depth limits (`maxDepth`, default `1`), coordinates durable child descriptors/catalogs, captures structured outputs, and emits scoped `subagent/start` and `subagent/end` lifecycle events.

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

Mount `@game-agent/subagent` whenever compositions delegate work to child agents (`subagent-spawn-in-process`, `subagent-fork-in-process`), persist child descriptors in parent session logs, or control continuable child trees via `@game-agent/tool-subagent-control`.

### Minimal configuration

`@game-agent/subagent` injects `['workingDirectory', 'sessionProjections']`, exports client-safe `./client` types plus `./typert` / `./remote` methods, and configures limits in [`src/index.ts`](src/index.ts):

```yaml
- id: subagent
  name: '@game-agent/subagent'
  config:
    maxActiveSubagents: 8
    maxDepth: 1
```

| Field | Default | Purpose |
|---|---|---|
| `maxActiveSubagents` | `8` | Volatile maximum live children sharing continuable parent links |
| `maxDepth` | `1` | Volatile default maximum delegation recursion depth for child runs |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`SubagentManager` (`manager.ts`) serializes child startup, message admission, cold resume, and teardown under per-child locks while tracking live capacity pools (`ActivationPool`). Durable `subagent/descriptor` and `subagent/catalog` session events (`descriptor.ts`, `catalog.ts`) allow ancestor trees (`listDescendants`), archive cascade cleanup (`archive-admission.ts`), and final output selection (`finalAssistantOutput`) to survive restarts. Child runs receive `STRUCTURED_OUTPUT_TOOL` scoping (`structured.ts`) when structured outputs are requested.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SubagentRuntime` (`ctx.subagents`), `Config`, scoped `subagent/*` events, Remote surface |
| [`src/manager.ts`](src/manager.ts) | `SubagentManager` owning startup, cold resume, locks, and activation lifetimes |
| [`src/child-agent.ts`](src/child-agent.ts) | Depth accounting, delegated policy overrides, child `AgentOptions` resolution |
| [`src/catalog.ts`](src/catalog.ts) & [`src/descriptor.ts`](src/descriptor.ts) | Durable parent catalog and model-hidden child descriptor session projections |
| [`src/structured.ts`](src/structured.ts) | Child-scoped structured-output capture tool and completion guard |
| [`src/continuation-messages.ts`](src/continuation-messages.ts) | Durable settlement and delivery guidance messages forwarded on completion |
| [`src/out-of-process.ts`](src/out-of-process.ts) | Out-of-process backend timing bounds and settlement helpers |
| [`src/control.ts`](src/control.ts) & [`src/control-types.ts`](src/control-types.ts) | Remote prompt/interrupt request validation and browser-safe `./client` types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`subagent/`](../README.md) — group overview of providers and delegation tools.
- [`@game-agent/subagent-spawn-in-process`](../subagent-spawn-in-process/README.md) — default fresh child `Agent` backend.
- [`@game-agent/tool-subagent`](../tool-subagent/README.md) — model-facing delegation tool backed by `ctx.subagents`.

-----

<a id="model-experience"></a>
## Model Experience

### Child settlement & structured output injection (`continuation-messages.ts`, `structured.ts`)

#### What the model sees

Parent sessions receive structured completion/settlement notifications (`createSettlementMessage`, `withResultDeliveryGuidance`) when child work concludes, while children with structured schemas see an internal `STRUCTURED_OUTPUT_TOOL` prompt instruction.

#### Token effect

Adds child-delegation status/result turns strictly on start/settlement transitions, bounded by final assistant output size rather than streaming child internals into the parent log.

#### KV Cache effect

Durable catalog and descriptor events remain hidden from model prompts (`descriptor.ts`), so parent KV Cache prefixes invalidate only when explicit settlement messages append at turn boundaries.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Delegation bounds enforce strict isolation and capacity ceilings:

- Requires at least one registered `SubagentProvider` (`spawn`, `fork`, etc.) before delegation tools can launch children.
- Recursion beyond `maxDepth` (default `1`) raises `SubagentDepthError`, and concurrent active children beyond `maxActiveSubagents` (default `8`) are rejected cleanly.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
