---
description: "Workflow engine (ctx.workflowEngine) that runs orchestration scripts in the sandboxed Node.js programmatic tool-calling runtime and starts each agent() call as a child through ctx.subagents."
kind: "package-reference"
---

# @game-agent/workflow-ptc

English | [中文](README.zh.md)

## Summary

`@game-agent/workflow-ptc` registers the workflow engine as `ctx.workflowEngine`. It validates each script's meta block and syntax on the host, then runs the script in a separate Node.js process of the programmatic tool-calling runtime under the calling session's sandbox file policy. Inside the script, `agent()`, `parallel()`, `pipeline()`, `phase()`, `log()`, and `args` are the only helpers; each `agent()` call becomes a child agent through `ctx.subagents`. Choose it whenever `@game-agent/tool-workflow` is mounted; caps bound concurrency, children per run, and items per call.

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

Mount the engine after `ctx.subagents`, the Node.js `ctx.ptcRuntime`, `ctx.sandboxPolicy`, and `ctx.workingDirectory`.

### When to choose it

Choose `@game-agent/workflow-ptc` as the engine behind [`@game-agent/tool-workflow`](../tool-workflow/README.md). It requires the Node.js runtime from [`@game-agent/ptc-runtime-node`](../../ptc-runtime/ptc-runtime-node/README.md) and refuses to load with another language runtime.

### Minimal configuration

```yaml
- id: workflow-ptc
  name: '@game-agent/workflow-ptc'
  config:
    provider: spawn
```

| Field | Type | Default | Description |
|---|---|---|---|
| `provider` | `string` | `spawn` | `ctx.subagents` provider that children run on; a request may override it |
| `maxConcurrentAgents` | `number` | `0` | Concurrent `agent()` calls; `0` resolves to `min(16, max(1, CPU cores - 2))` |
| `maxTotalAgents` | `number` | `1000` | `agent()` calls one run may start; a request may lower it |
| `maxItemsPerCall` | `number` | `4096` | Items one `parallel()` or `pipeline()` call accepts |
| `syncTimeoutMs` | `number` | `5000` | Time limit for the script's first synchronous slice |

[`src/index.ts`](src/index.ts) defines the `Config` schema and the engine.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how a script runs; configuration is covered in [Use this package](#use-this-package).

### Design concept

`start()` validates the meta block, parses the body on the host (a body that still contains `export const meta` is rejected), resolves the child provider and the per-run child cap, and returns a `PtcWorkflowRun`. The run resolves the parent's working directory and the sandbox policy of the parent session, and fails when the runtime cannot enforce a policy other than `danger-full-access`. The guest program runs inside the runtime process, creates a fresh VM context with the script helpers, and calls back to the host for every `agent()` call and progress batch, so children run as ordinary agents with their own tools. Ordinary child failures resolve to `null`; fatal `WorkflowError`s end the run.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcWorkflowEngine`, `Config`, request validation, and `workflow/*` events |
| [`src/host.ts`](src/host.ts) | `PtcWorkflowRun`: runtime invocation, child ownership, cancellation, and progress |
| [`src/runtime.ts`](src/runtime.ts) | `WorkflowExecution`: script helpers, concurrency limits, and result serialization |
| [`src/guest.ts`](src/guest.ts) | Guest entry that runs one workflow inside the runtime process |
| [`src/guest-source.ts`](src/guest-source.ts) | Generated guest program text sent to the runtime |
| [`src/meta.ts`](src/meta.ts) | `validateMeta()` for the meta block |
| [`src/realm.ts`](src/realm.ts) | `materializeFromRealm()` for values crossing the VM boundary |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/workflow/`](../README.md) — group overview of the engine interface, engine, and tool.
- [`@game-agent/workflow`](../workflow/README.md) — the interface and error codes this engine implements.
- [`@game-agent/ptc-runtime-node`](../../ptc-runtime/ptc-runtime-node/README.md) — the Node.js runtime that executes scripts.
- [`@game-agent/subagent`](../../subagent/subagent/README.md) — child agent providers behind `agent()`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through [`@game-agent/tool-workflow`](../tool-workflow/README.md), whose tool result carries the script's return value; each child started by `agent()` is a separate agent with its own context.

#### KV Cache effect

The engine adds no prompt text or tools to the calling agent, so the caller's cached prefix is unaffected; each child builds its own request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts), [`src/host.ts`](src/host.ts), and [`src/runtime.ts`](src/runtime.ts):

- Scripts have no file system, network, timer, or Node.js APIs; all work happens in children.
- `agent()` accepts only `label`, `phase`, `schema`, `provider`, and `model`; `effort`, `isolation`, and `agentType` are rejected as unsupported.
- `opts.schema` must be an object-rooted JSON Schema in the subset the shared tool-schema validator accepts; anything else ends the run with `UNSUPPORTED_SCHEMA`.
- Only the first synchronous slice of a script has a time limit; the run as a whole has none and ends through cancellation.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
