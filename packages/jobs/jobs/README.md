---
description: "Abstract ctx.jobs JobRegistry Service Definition, session-fenced job lifecycle contracts, bounded output ring reads, and client-safe ./view types."
kind: "package-reference"
---

# @game-agent/jobs

English | [中文](README.zh.md)

## Summary

`@game-agent/jobs` defines the abstract `JobRegistry` kernel service (`ctx.jobs`), decoupling background job producers (`@game-agent/tool-bash`, `@game-agent/tool-pwsh`, subagents) from registry storage and model job controls (`@game-agent/tool-jobs`). It specifies session-fenced access (`start`, `list`, `get`, `read`, `readAt`, `kill`, `wait`, `remove`), controller admission (`attachController`), first-wins settlement with `awaited` tracking, `JOB_ERROR_CODES`, workspace archive admission, and client-safe `./view` projections. Constructing `JobRegistry` directly throws; mount `@game-agent/jobs-local` at runtime.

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

Depend on `@game-agent/jobs` when starting background work on `ctx.jobs`, subscribing to `ctx.jobs.events`, or importing client-safe `JobView` types from `@game-agent/jobs/view`.

### When to choose it

Use `@game-agent/jobs` as the shared seam for any producer or UI/controller reading background jobs. Profiles must mount `@game-agent/jobs-local` (not `@game-agent/jobs` directly) to supply `ctx.jobs`; `JobRegistry`'s constructor explicitly throws if instantiated directly.

### Minimal configuration

`@game-agent/jobs` exports an abstract `Service` subclass (`super(ctx, 'jobs')`) with no plugin `Config`. UI/wire consumers import the Host-free leaf entry:

```ts
import type { JobView, JobStatus, JobChunk } from '@game-agent/jobs/view'
import { JobError, type JobId } from '@game-agent/jobs'
```

See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), [`src/view.ts`](src/view.ts), and [`src/error.ts`](src/error.ts) for full contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Controller admission and scoped events**: `start()` refuses work with `JOB_CONTROLLER_UNAVAILABLE` unless an `attachController()` registration covers the owner's scope, ensuring producers never launch uncollectable background work.
- **Session-fenced access and dual readers**: Every read/wait/kill/remove checks `caller` against the job's session owner (`JOB_FOREIGN_SESSION`). `read()` advances the model's consuming cursor and delivers `result` once after settlement, whereas `readAt(id, from)` reads non-consumingly at absolute byte offsets.
- **Archive admission and client-safe leaf**: [`src/archive-admission.ts`](src/archive-admission.ts) registers the `'job'` family on `ctx.workspace` so archiving a session checks running/stopping jobs and cancels them on confirmed archive. [`src/view.ts`](src/view.ts) stays free of Host imports for browser and RPC wire consumers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `JobRegistry` abstract service, `Context.jobs` augmentation, and direct-instantiation guard |
| [`src/types.ts`](src/types.ts) | `JobSpec`, `JobHandle`, `JobHooks`, `JobRead`, `JobOutputRead`, `JobEvent`, and `JobKindMap` |
| [`src/view.ts`](src/view.ts) | `./view` leaf exporting `JobView`, `JobStatus`, `JobKind`, `JobChannel`, and `JobChunk` |
| [`src/brand.ts`](src/brand.ts) | Branded `JobId` type and constructor |
| [`src/error.ts`](src/error.ts) | `JOB_ERROR_CODES` (6 codes) and `JobError` class |
| [`src/archive-admission.ts`](src/archive-admission.ts) | `installJobArchiveAdmission()` integrating live session jobs with `@game-agent/workspace` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Jobs Group Overview](../README.md) — compares the seam, local registry, and job tools.
- [`@game-agent/jobs-local`](../jobs-local/README.md) — in-memory implementation of `JobRegistry`.
- [`@game-agent/tool-jobs`](../tool-jobs/README.md) — attaches the required controller and exposes `job_output` / `job_list` / `job_kill`.
- [`@game-agent/workspace`](../../workspace/workspace/README.md) — consumes `installJobArchiveAdmission()` during session archive checks.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-jobs`, `@game-agent/tool-bash`, and `@game-agent/tool-pwsh`: `JobView`, `JobError`, and consuming `read()` cursor semantics shape job statuses, incremental output, and error messages returned to the model.

#### KV Cache effect

None directly; `@game-agent/jobs` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/error.ts`](src/error.ts):

- Cannot be mounted directly as a plugin row; `new JobRegistry()` throws unless subclassed by a concrete provider such as `@game-agent/jobs-local`.
- `start()` fails with `JOB_CONTROLLER_UNAVAILABLE` if no controller (`@game-agent/tool-jobs`) is attached for the owner's scope.
- Job records and output rings are designed around active session lifetimes; settled records remain in memory until owner/service disposal or explicit `remove()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
