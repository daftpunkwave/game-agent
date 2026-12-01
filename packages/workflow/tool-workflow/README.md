---
description: "Model-facing workflow tool that runs a JavaScript orchestration script through ctx.workflowEngine, in the foreground or as a background job, and records each run in the parent session."
kind: "package-reference"
---

# @game-agent/tool-workflow

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-workflow` registers the model-facing `workflow` tool (name configurable) and a prompt section that limits its use to explicit requests for a workflow or large multi-agent orchestration. A call passes a JavaScript script, a meta block, and optional `args`; the tool starts it on `ctx.workflowEngine`, waits for the JSON result, and turns any non-completed stop into a tool error. With `run_in_background`, the run becomes a background job instead. Each run started by a top-level tool call is also recorded in the parent session as `tool-workflow/*` events.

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

Mount the tool after `ctx.tools`, `ctx.systemPrompt`, and a workflow engine such as [`@game-agent/workflow-ptc`](../workflow-ptc/README.md).

### When to choose it

Choose `@game-agent/tool-workflow` when the model should be able to fan one task out to many subagents with phases and structured results. Background runs need a live `ctx.jobs` registry with a controller for the caller, such as [`@game-agent/jobs-local`](../../jobs/jobs-local/README.md) with [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.md); without one, set `enableRunInBackground: false`.

### Minimal configuration

```yaml
- id: tool-workflow
  name: '@game-agent/tool-workflow'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `toolName` | `string` | `workflow` | Model-facing tool name; the prompt section is named `tool:<toolName>` |
| `maxResultChars` | `number` | `50000` | Rendered result length; a longer JSON value is truncated with a notice |
| `enableRunInBackground` | `boolean` | `true` | Expose `run_in_background`; when `false`, background calls are rejected |

[`src/index.ts`](src/index.ts) defines `Config`, the tool schema, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains the two run paths; the contract is covered in [Use this package](#use-this-package).

### Design concept

`apply()` registers the `tool:<toolName>` prompt section and the tool through `ctx.tools.register`, so calls run through the shared tool execution pipeline. A foreground call starts the run, awaits `run.result`, always disposes the run, and renders the value as JSON within `maxResultChars`. A background call registers an owned `ctx.jobs` job that starts the run and returns the job id at once; `workflow/*` progress streams into the job's output as log lines that `job_output` does not show to the model, and the value arrives with the job's completion notice. Independently, for calls that are not nested inside another tool call, a recorder writes `tool-workflow/run-start`, `agent-start`, `agent-end`, and `run-end` events into the parent session; if an append fails it logs a warning and stops recording that run.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, tool schema and description, foreground and background paths, and the session recorder |
| [`src/record.ts`](src/record.ts) | Progress mirror from `workflow/*` events into a background job's output |
| [`src/types.ts`](src/types.ts) | `tool-workflow/*` session event declarations and payload types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/workflow/`](../README.md) — group overview of the engine interface, engine, and tool.
- [`@game-agent/workflow-ptc`](../workflow-ptc/README.md) — the engine that executes scripts and starts children.
- [`@game-agent/jobs`](../../jobs/jobs/README.md) — background job registry behind `run_in_background`.
- [`@game-agent/subagent`](../../subagent/subagent/README.md) — child agents that each `agent()` call creates.

-----

<a id="model-experience"></a>
## Model Experience

### `workflow` and `tool:workflow`

#### What the model sees

A `tool:workflow` prompt paragraph that allows the tool only when the user explicitly asks for a workflow or large multi-agent orchestration and prefers plain subagent calls for one or two delegations. The tool description documents the script helpers (`agent`, `pipeline`, `parallel`, `phase`, `log`, `args`), which misuses end the script, and the absence of file, network, timer, and Node.js APIs. Parameters are `script`, `meta`, optional `args`, and optional `run_in_background`. A foreground result is the script's JSON value; a background result is a job id.

#### Token effect

One prompt paragraph and one long tool description in every request while mounted; results add the rendered JSON value, capped at `maxResultChars`.

#### KV Cache effect

The section and schema are fixed for a given configuration, so they stay in the stable request prefix; changing `toolName` or `enableRunInBackground`, or unmounting the plugin, changes the prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts):

- Scripts are passed inline on every call; there is no saved workflow library to list or reuse.
- A background run fails with a context error when no `ctx.jobs` registry with a controller for the caller is mounted.
- Results longer than `maxResultChars` are truncated in the rendered text.
- Session records are written only for runs started by top-level tool calls, not for calls nested in a programmatic tool-calling program, and stop for the rest of a run after the first failed append.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
