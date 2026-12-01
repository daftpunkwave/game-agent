---
description: "Model-facing job_output, job_list, and job_kill tools over ctx.jobs, attaching the job controller and delivering in-session completion notices."
kind: "package-reference"
---

# @game-agent/tool-jobs

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-jobs` attaches the required job controller (`ctx.jobs.attachController('tool-jobs')`), registers `job_output`, `job_list`, and `job_kill`, and delivers uncollected background job completion notices to owning agent sessions. When a job settles unawaited, it injects a notice into a busy owner's inbox or wakes an idle owner (`completionDelivery: 'wakeup'`, optionally bounded by `maxConsecutiveWakes`), carrying output inline when it fits `inlineOutputBytes` (`2048`). Pending notices are withdrawn automatically if the model reads them first with `job_output`.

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

Mount `@game-agent/tool-jobs` alongside `@game-agent/jobs-local` (`@game-agent/base` includes both) whenever agents may start or manage background jobs.

### When to choose it

Mount `@game-agent/tool-jobs` in any profile using `@game-agent/jobs-local` with `@game-agent/tool-bash`, `@game-agent/tool-pwsh`, or subagent background work; `ctx.jobs.start()` refuses producers unless an attached controller serves the owner.

### Minimal configuration

All `Config` fields are optional; omit `maxConsecutiveWakes` for unbounded idle wakes or set it to cap self-waking loops:

```yaml
- id: tool-jobs
  name: '@game-agent/tool-jobs'
  config:
    waitTimeoutMs: 30000
    maxWaitTimeoutMs: 600000
    completionDelivery: wakeup
    inlineOutputBytes: 2048
```

| Field | Type | Default | Description |
|---|---|---|---|
| `waitTimeoutMs` | `number` | `30000` | Default wait duration when `job_output` sets `wait: true` without `timeout_ms`. |
| `maxWaitTimeoutMs` | `number` | `600000` | Maximum allowed `timeout_ms` on `job_output` (`waitTimeoutMs` must not exceed this cap). |
| `completionDelivery` | `'wakeup' \| 'quiet'` | `'wakeup'` | `'wakeup'` starts a follow-up turn on an idle owner; `'quiet'` leaves notices in the inbox until the next turn. |
| `maxConsecutiveWakes` | `number` | `undefined` (unbounded) | Positive integer cap on consecutive idle completion wakes before degrading to `inject()`, reset by user input. |
| `inlineOutputBytes` | `number` | `2048` | Maximum UTF-8 bytes for an inline completion notice (0 never inlines; oversized notices point to `job_output`). |

See [`src/index.ts`](src/index.ts) and [`src/render.ts`](src/render.ts) for schemas, notice framing, and `finalizeContent` bounding.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Controller attachment and scoped delivery**: `apply()` calls `ctx.jobs.attachController('tool-jobs')` and subscribes to `ctx.jobs.events` under `{ owners: 'scope' }` so preset mounts never intercept another preset's agents.
- **Unawaited completion notices and deduplication**: When a job settles with `awaited: false` (and was not killed via `job_kill` or `cause: 'teardown'`), `deliverSettlement()` reads and inlines output if it fits `inlineOutputBytes` and `job.outputLimitBytes`, or emits a compact pointer to `job_output`. If `job_output` runs before the notice is logged, it cancels the pending inbox message and prepends any held output once.
- **User-steer release and output caps**: Blocking `job_output` (`wait: true`) listens on `agent/inbox/inserted` and releases early when user-authored input arrives, holding suppressed settlements until the read commits. `finalizeJobContent` enforces producer-specific `outputLimitBytes` caps.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), notice delivery, `job_output`, `job_list`, and `job_kill` |
| [`src/render.ts`](src/render.ts) | `PublicJobSnapshot`, `publicJob()`, `statusLine()`, and `renderModelDelta()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Jobs Group Overview](../README.md) — places `tool-jobs` alongside `jobs` and `jobs-local`.
- [`@game-agent/jobs`](../jobs/README.md) — `JobRegistry` service seam and `JOB_CONTROLLER_UNAVAILABLE` admission rule.
- [`@game-agent/jobs-local`](../jobs-local/README.md) — in-memory registry backing `ctx.jobs`.
- [`@game-agent/tool-bash`](../../shell/tool-bash/README.md) — primary shell producer creating background and timeout-promoted jobs.

-----

<a id="model-experience"></a>
## Model Experience

### `job_output`, `job_list`, `job_kill`, and completion notices

#### What the model sees

The model receives `job_output` (`job_id`, `wait`, `timeout_ms`), `job_list`, and `job_kill` (`job_id`, `reason`), plus the `tool:jobs` `ctx.systemPrompt` section advising against busy-polling and reminding it to collect or kill background jobs before answering. Uncollected completions arrive as `user/message` entries (`source.kind: 'tool-jobs'`) containing either inline output or a pointer to `job_output`.

#### Token effect

`inlineOutputBytes` (default `2048`) prevents large background logs from flooding completion notices automatically, while `job_output` enforces per-producer `outputLimitBytes` and incremental delta reads (`renderModelDelta`).

#### KV Cache effect

The `tool:jobs` system prompt section and the three tool schemas remain static across turns, while asynchronous completion notices append chronologically as user messages without altering the prompt prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Omitting `maxConsecutiveWakes` leaves idle completion wakes unbounded, so a self-scheduling turn that launches new background jobs on every wake can continue until stopped.
- User-steer early release in `job_output` inspects `agent.inbox.nextStep` for `source.kind === 'user'`; any plugin-injected message tagged `source.kind: 'user'` also releases a `wait: true` call early.
- When `inlineOutputBytes: 0` or a job's output exceeds `inlineOutputBytes`, the notice tells the model to call `job_output` rather than delivering output inline.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
