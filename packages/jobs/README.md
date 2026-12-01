---
description: "The jobs package group: abstract ctx.jobs background job registry seam, in-memory local registry, and model-facing job control tools."
kind: "package-group"
---

# jobs/ — Background Job Registry and Model Controls

English | [中文](README.zh.md)

## Summary

The `jobs/` package group tracks long-running asynchronous tool work independently of shell executors and subagent runners. `@game-agent/jobs` defines the abstract `JobRegistry` service (`ctx.jobs`), client-safe projections (`./view`), `JobError` codes, and workspace archive admission checks. `@game-agent/jobs-local` implements `ctx.jobs` in memory with bounded UTF-8 output rings, pull-source pumps, per-owner concurrency limits, and scoped event routing. `@game-agent/tool-jobs` attaches the required job controller, registers `job_output`, `job_list`, and `job_kill`, and delivers uncollected completion notices into agent sessions.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three packages separate the abstract `ctx.jobs` contract, the in-memory registry implementation, and the model-facing job control plugin:

| Package | Kind / Key | Role |
|---|---|---|
| [`jobs/`](jobs/README.md) | `ctx.jobs` | Abstract `JobRegistry` service, `./types`, client-safe `./view` projections, and `JobError` |
| [`jobs-local/`](jobs-local/README.md) | `LocalJobRegistry` (`ctx.jobs`) | Process-local registry with `OutputRing` retention, pull pumps, and scoped `JobEventHub` |
| [`tool-jobs/`](tool-jobs/README.md) | `tool-jobs` | Attaches job controller, registers `job_output`/`job_list`/`job_kill`, and delivers completion notices |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — maps `ctx.jobs` alongside shell and subagent producers.
- [`@game-agent/tool-bash`](../shell/tool-bash/README.md) and [`@game-agent/tool-pwsh`](../shell/tool-pwsh/README.md) — start background and timeout-promoted shell jobs on `ctx.jobs`.
- [`@game-agent/subagent`](../subagent/subagent/README.md) — integrates subagent runs with `ctx.jobs` supervision.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
