---
description: "Host job Remote owner (ctx.jobController) streaming per-session background job rosters, coalesced output frames, and kill actions."
kind: "package-reference"
---

# @game-agent/api-job-controller

English | [中文](README.zh.md)

## Summary

`@game-agent/api-job-controller` registers `JobController` (`ctx.jobController`, `inject = ['jobs', 'typert']`), exposing the generated `job` Typert Remote namespace (`./typert`, `./remote`) with client-safe wire types (`./types`). It streams coalesced per-session job rosters (`list`) and byte-bounded per-job output observations (`follow`) while forwarding explicit user `kill` requests cleanly to `ctx.jobs`.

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

Mount `@game-agent/api-job-controller` in web hosts whenever client UIs monitor live background jobs or cancel running tasks started under `ctx.jobs`. Browser callers consume types from `./types` without importing host runtime code.

### Minimal configuration

`@game-agent/api-job-controller` defines coalescing and frame-budget defaults (`observeFlushMs`, `observeMaxFrameBytes`) in [`src/index.ts`](src/index.ts):

```yaml
- id: api-job-controller
  name: '@game-agent/api-job-controller'
  config:
    observeFlushMs: 100
    observeMaxFrameBytes: 65536
```

| Field | Default | Purpose |
|---|---|---|
| `observeFlushMs` | `100` | Coalescing window in milliseconds after a registry commit before reading rows or output |
| `observeMaxFrameBytes` | `65536` | Soft byte cap per emitted observation output frame (oversized single chunks ship whole) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`RowsOptions` (`rows.ts`) pushes whole-roster replacements on lifecycle changes so reconnecting clients stay consistent without diff drift. `ObserveJobOptions` (`observe.ts`) pairs with `OutputWaiter` (`wake.ts`) to coalesce rapid bursts into byte-bounded frames (`observeMaxFrameBytes`) from `ctx.jobs` rings until terminal settlement.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `JobController` (`ctx.jobController`), `Config`, `list`/`follow`/`kill` Remote methods |
| [`src/observe.ts`](src/observe.ts) | Per-job observation generator (anchor, coalesced output, terminal status) |
| [`src/rows.ts`](src/rows.ts) | Per-session whole-roster stream generator |
| [`src/wake.ts`](src/wake.ts) | `OutputWaiter` and abortable `sleep` coalescing bursts cleanly |
| [`src/types.ts`](src/types.ts) | Client-safe `JobListFrame`, `JobFollowFrame`, `JobKillRequest` (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`api/`](../README.md) — group overview of Remote controllers and gateway services.
- [`@game-agent/jobs`](../../jobs/jobs/README.md) — underlying `ctx.jobs` background-job registry seam.
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.md) — streams `follow` and `list` generators to clients.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/api-job-controller` streams background-job state and output strictly to operator/browser UIs without entering model prompts or tools.

#### KV Cache effect

This controller serves read-only client Remote streams and user kill requests, leaving model KV Cache prefixes completely untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Remote stream behavior relies on host job registry composition and soft framing:

- Requires `ctx.jobs` and `ctx.typert` in the active kernel tree; missing a `ctx.jobs` provider yields unavailable jobs.
- `observeMaxFrameBytes` is a soft ceiling: a single output chunk larger than the budget still ships intact rather than splitting mid-chunk.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
