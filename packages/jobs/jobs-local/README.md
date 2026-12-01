---
description: "LocalJobRegistry process-local implementation of ctx.jobs with bounded UTF-8 output rings, pull pumps, owner concurrency caps, and scoped event hub."
kind: "package-reference"
---

# @game-agent/jobs-local

English | [中文](README.zh.md)

## Summary

`@game-agent/jobs-local` implements `ctx.jobs` (`LocalJobRegistry`) in process memory. It enforces per-owner concurrency limits (`maxConcurrentJobsPerOwner`, default `10`), retains job output in bounded UTF-8 `OutputRing` buffers with live (`retainBytes`, default `256 KiB`) and post-settlement (`settledRetainBytes`, default `16 KiB`) caps, pumps pull sources on `pumpPollMs` (`150` ms) with a final pre-settlement drain, and routes events through `ScopedLayers` (`JobEventHub`). Records outlive producer/controller fibers and clean up on agent or service disposal.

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

Mount `@game-agent/jobs-local` alongside `@game-agent/tool-jobs` (`@game-agent/base` mounts it under id `jobs`) to provide `ctx.jobs`.

### When to choose it

Choose `@game-agent/jobs-local` whenever background shell commands or in-process subagents need `ctx.jobs` within one host runtime process. Replace it only if jobs must persist or coordinate across separate host processes.

### Minimal configuration

All four `Config` fields are positive integers with defaults:

```yaml
- id: jobs
  name: '@game-agent/jobs-local'
  config:
    maxConcurrentJobsPerOwner: 10
    retainBytes: 262144
    settledRetainBytes: 16384
    pumpPollMs: 150
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxConcurrentJobsPerOwner` | `number` | `10` | Maximum `running` + `stopping` jobs per exact owner (or shared unowned bucket) before throwing `JOB_LIMIT_REACHED`. |
| `retainBytes` | `number` | `262144` (256 KiB) | Live ring retention per job in UTF-8 bytes before oldest chunks are evicted. |
| `settledRetainBytes` | `number` | `16384` (16 KiB) | Ring retention kept after settlement (unconsumed bytes above this cap survive until the first terminal `read()`). |
| `pumpPollMs` | `number` | `150` | Poll interval in milliseconds for `JobOutputSource` pull sources. |

See [`src/index.ts`](src/index.ts), [`src/ring.ts`](src/ring.ts), [`src/pump.ts`](src/pump.ts), and [`src/events.ts`](src/events.ts) for internals.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Absolute-offset `OutputRing`**: [`src/ring.ts`](src/ring.ts) appends UTF-8 chunks at monotonically increasing `total` byte offsets, trims head chunks safely along UTF-8 code-point boundaries, and records `gapBefore: true` / `lossy: true` when reads request evicted offsets. `read()` preserves unread bytes across settlement until the first terminal model read trims down to `settledRetainBytes`.
- **Pull-source pump**: [`src/pump.ts`](src/pump.ts) polls `JobOutputSource` readers at `pumpPollMs`, serializes final drain before settlement so no trailing bytes are lost, and stores per-source `spillPaths` independently of chunk eviction.
- **Scoped controllers and event isolation**: `ScopedLayers` (`@game-agent/scope`) keeps `attachController()` and `{ owners: 'scope' }` subscriptions isolated per agent preset composition, while [`src/events.ts`](src/events.ts) isolates listener exceptions with `ctx.logger.warn`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalJobRegistry` service, `Config` schema, `TASK_WAIT_TIMEOUT`, ownership, and teardown |
| [`src/ring.ts`](src/ring.ts) | `OutputRing` bounded UTF-8 chunk buffer with non-moving absolute byte offsets |
| [`src/pump.ts`](src/pump.ts) | `startPump()` polling pull sources and performing final pre-settlement drain |
| [`src/events.ts`](src/events.ts) | `JobLayer` and `JobEventHub` scoped/filtered event dispatcher |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Jobs Group Overview](../README.md) — compares `jobs-local`, `jobs`, and `tool-jobs`.
- [`@game-agent/jobs`](../jobs/README.md) — `JobRegistry` contract, `JobError` codes, and `./view` types.
- [`@game-agent/tool-jobs`](../tool-jobs/README.md) — attaches the controller and surfaces `job_output`, `job_list`, and `job_kill`.
- [`@game-agent/scope`](../../core/scope/README.md) — provides `ScopedLayers` used to isolate controllers and `{ owners: 'scope' }` listeners.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-jobs`, `@game-agent/tool-bash`, and `@game-agent/tool-pwsh`: `retainBytes`, `settledRetainBytes`, and `maxConcurrentJobsPerOwner` govern how much buffered output remains readable and when `JOB_LIMIT_REACHED` errors ask the model to `job_kill` idle jobs.

#### KV Cache effect

None directly; `@game-agent/jobs-local` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/ring.ts`](src/ring.ts):

- All job metadata and `OutputRing` buffers reside purely in process memory and are lost on process exit or service disposal (`cause: 'teardown'`).
- Enforces a fixed `maxConcurrentJobsPerOwner` (default `10`) across `running` + `stopping` jobs per owner (or shared unowned bucket), rejecting additional starts with `JOB_LIMIT_REACHED`.
- Pull sources are polled on `pumpPollMs` (default `150` ms) rather than pushed via event interrupts until the final pre-settlement drain.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
