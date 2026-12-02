---
description: "Workflow engine interface (ctx.workflowEngine): the abstract WorkflowEngine service, run and result types, WorkflowError codes, and observe-only workflow/* lifecycle events."
kind: "package-reference"
---

# @game-agent/workflow

English | [中文](README.zh.md)

## Summary

`@game-agent/workflow` defines the interface every workflow engine implements. It declares the abstract `WorkflowEngine` service registered as `ctx.workflowEngine`, whose `start()` takes a script, its meta block, optional arguments, and a parent agent and returns a run whose `result` never rejects. It also defines `WorkflowError` with machine-routable codes and six observe-only `workflow/*` events. Use it to write an engine or to observe runs; it executes nothing itself.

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

Import the types from `@game-agent/workflow` (or `@game-agent/workflow/types`, which has no runtime imports), and mount a concrete engine such as [`@game-agent/workflow-ptc`](../workflow-ptc/README.md).

### When to choose it

Depend on this package when you implement a workflow engine, start runs from another plugin, or listen to `workflow/*` events. The model-facing tool lives in [`@game-agent/tool-workflow`](../tool-workflow/README.md); this package adds nothing a model can see.

### Minimal configuration

This package has no plugin row of its own. An engine extends the abstract service:

```ts
import WorkflowEngine, { type WorkflowRun, type WorkflowStartRequest } from '@game-agent/workflow'

class MyEngine extends WorkflowEngine {
  start(request: WorkflowStartRequest): WorkflowRun {
    throw new Error('not implemented')
  }
}
```

`WorkflowStartRequest` carries `script`, `meta` (`name`, `description`, optional `whenToUse` and `phases`), optional `args`, `subagentProvider`, `maxTotalAgents`, the `parent` agent, and an optional `signal`. [`src/runtime-types.ts`](src/runtime-types.ts) and [`src/types.ts`](src/types.ts) are the authoritative definitions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains the contract an engine must keep; the types are covered in [Use this package](#use-this-package).

### Design concept

An engine throws `WorkflowError` synchronously when a request cannot start, for example `META_INVALID` or `SCRIPT_PARSE`. Once a `WorkflowRun` is returned, every failure resolves through `result.stopReason` (`completed`, `cancelled`, or `error`) with an optional `errorCode`, and `dispose()` waits for the script and its children to settle. Every `WorkflowErrorCode` is fatal, so `parallel()` and `pipeline()` re-throw it instead of turning one item into `null`. `emitWorkflowEvent()` dispatches `workflow/start`, `workflow/phase`, `workflow/log`, `workflow/agent-start`, `workflow/agent-end`, and `workflow/end`, and logs listener failures instead of letting them affect the run.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkflowEngine`, `WorkflowError`, `isFatalWorkflowError`, and the `workflow/*` event declarations |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `WorkflowStartRequest` and `WorkflowRun` |
| [`src/types.ts`](src/types.ts) | Run identity, meta, result, and event payload types without runtime imports |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/workflow/`](../README.md) — group overview of the engine interface, engine, and tool.
- [`@game-agent/workflow-ptc`](../workflow-ptc/README.md) — the engine implementation in this repository.
- [`@game-agent/tool-workflow`](../tool-workflow/README.md) — the model-facing tool that starts runs.

-----

<a id="model-experience"></a>
## Model Experience

None, as this package only declares the engine interface and events; the model sees workflows through [`@game-agent/tool-workflow`](../tool-workflow/README.md).

#### KV Cache effect

The package adds no prompt text and no tools, so the cached request prefix is unaffected.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current contract verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- The `workflow/end` event carries the stop reason, error, and agent count but not the result value; consumers that need the value read `run.result`.
- Events are observe-only: listeners cannot pause, steer, or cancel a run.
- Workflows are scripts passed in each request; this package has no storage for saved workflows.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
