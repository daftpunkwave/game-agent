---
description: "The workflow package group: the workflow engine interface, its engine on the sandboxed Node.js programmatic tool-calling runtime, and the model-facing workflow tool under packages/workflow/."
kind: "package-group"
---

# workflow/ — Scripted Multi-Agent Orchestration

English | [中文](README.zh.md)

## Summary

The `workflow` package group lets a model run a JavaScript orchestration script that fans work out to many subagents and returns one JSON value. `@game-agent/workflow` defines the `ctx.workflowEngine` interface, its run vocabulary, and `workflow/*` events; `@game-agent/workflow-ptc` implements it in the sandboxed Node.js programmatic tool-calling runtime; `@game-agent/tool-workflow` exposes the `workflow` tool, optionally as a background job. Scripts have no file system, network, or timer APIs: every unit of work is a subagent.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The three packages split the engine interface, the engine, and the model-facing tool.

| Package | Service / Plugin | Role |
|---|---|---|
| [`workflow/`](workflow/README.md) | `ctx.workflowEngine` (`WorkflowEngine`) | Abstract engine interface, run and result types, error codes, and `workflow/*` events |
| [`workflow-ptc/`](workflow-ptc/README.md) | `ctx.workflowEngine` | Engine that runs scripts in the sandboxed Node.js runtime and starts children through `ctx.subagents` |
| [`tool-workflow/`](tool-workflow/README.md) | `tool-workflow` | Model-facing `workflow` tool with foreground and background runs and session records |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/subagent`](../subagent/subagent/README.md) — child agent providers that every `agent()` call runs through.
- [`@game-agent/ptc-runtime`](../ptc-runtime/ptc-runtime/README.md) — the programmatic tool-calling runtime the engine executes scripts in.
- [`@game-agent/jobs`](../jobs/jobs/README.md) — background job registry used by `run_in_background`.

<a id="dev-note"></a>
## Dev Note

None.
