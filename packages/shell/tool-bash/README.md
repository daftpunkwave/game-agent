---
description: "Model-facing bash tool over ctx.shell supporting foreground execution, background promotion via ctx.jobs, shell-env injection, and sandbox escalation."
kind: "package-reference"
---

# @game-agent/tool-bash

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-bash` registers the model-facing `bash` tool over `ctx.shell`, `ctx.shellEnv`, `ctx.workingDirectory`, and `ctx.systemPrompt`. Each call spawns a fresh `bash -c` process with trusted `GAME_AGENT_*` variables and session working directory resolution. When `ctx.jobs` is mounted and `enableRunInBackground` is true, explicit `run_in_background` calls return a `jobId` immediately, and foreground calls exceeding `timeoutMs` promote to background jobs (when `promoteOnTimeout` is true) instead of being killed. When `ctx.shell.sandboxMode` is defined, `sandbox_permissions` / `justification` escalation is advertised and routed through `ctx.approval`.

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

Mount `@game-agent/tool-bash` alongside a `ctx.shell` bash provider (`@game-agent/bash-sandbox` or `@game-agent/bash-local`), `@game-agent/shell-env`, and optionally `@game-agent/jobs` + `@game-agent/tool-jobs`.

### When to choose it

Choose `@game-agent/tool-bash` on POSIX deployments needing fresh-process `bash -c` execution with background job promotion (`ctx.jobs`) and per-call sandbox escalation. Choose `@game-agent/tool-bash-persistent` when the model needs a stateful PTY shell across calls, or `@game-agent/tool-pwsh` on Windows.

### Minimal configuration

`@game-agent/base` mounts `tool-bash` enabled off Windows (`process.platform !== 'win32'`) with defaults (`enableRunInBackground: true`, `promoteOnTimeout: true`):

```yaml
- id: tool-bash
  name: '@game-agent/tool-bash'
  config:
    enableRunInBackground: true
    promoteOnTimeout: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `enableRunInBackground` | `boolean` | `true` | Expose `run_in_background` when `ctx.jobs` is composed; `false` removes it and rejects `run_in_background: true`. |
| `promoteOnTimeout` | `boolean` | `true` | Promote timed-out foreground commands into `ctx.jobs` background jobs instead of killing them (requires `ctx.jobs` and `enableRunInBackground: true`). |

See [`src/index.ts`](src/index.ts), [`src/background.ts`](src/background.ts), and [`src/render.ts`](src/render.ts) for schemas, job hooks, and output formatting.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Dynamic `ctx.jobs` re-registration**: When `enableRunInBackground` is true, `apply()` registers a foreground-only `bash` tool initially and swaps it for the job-backed variant whenever `ctx.inject(['jobs'], ...)` is active, restoring the foreground-only variant if `ctx.jobs` unloads while `tool-bash` remains active.
- **Job-backed foreground wait and promotion**: With `ctx.jobs` and `promoteOnTimeout`, foreground calls register with `ctx.jobs.start()` under `onExpiry: 'none'` and await `registry.wait(id, timeoutMs)`. If the command settles before timeout, the job record is removed immediately; if the wait expires while running, a consuming `registry.read()` seeds the promoted result and hands off the `jobId` for `job_output` / `job_kill`.
- **Sandbox escalation and denial rendering**: If `ctx.shell.sandboxMode` is defined, `ctx.sandboxPolicy` is required at load time; `approveEscalation()` gates strictly wider mode requests through `ctx.approval`, and [`src/render.ts`](src/render.ts) appends `[exit code: N]`, `[killed by signal: X]`, `[timed out after N ms]`, and `[sandbox: ...]` markers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), validation, job wiring, and `bash` tool definition |
| [`src/background.ts`](src/background.ts) | `processJob()`, `processSources()`, `processOutcome()`, and `ringDelta()` bridging `ShellExecution` to `ctx.jobs` |
| [`src/render.ts`](src/render.ts) | `renderResult()`, `renderPromoted()`, `renderJobRead()`, and `parseExitStatus` re-export |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `tool-bash`, `tool-bash-persistent`, and `tool-pwsh`.
- [`@game-agent/shell`](../shell/README.md) — `ctx.shell` service contract and `parseExitStatus()`.
- [`@game-agent/bash-sandbox`](../bash-sandbox/README.md) — confining `ctx.shell` provider paired with `tool-bash`.
- [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.md) — `job_output`, `job_list`, and `job_kill` tools managing promoted or background bash jobs.

-----

<a id="model-experience"></a>
## Model Experience

### `bash`

#### What the model sees

The model sees the `bash` tool (`description`, `command`, optional `timeoutMs`, `workdir`, conditional `run_in_background`, and conditional `sandbox_permissions` / `justification`) plus the `tool:bash` `ctx.systemPrompt` section reminding it to check `[exit code: N]` markers. Foreground outputs append stdout, optional `--- stderr ---` sections, truncation/spill paths, and status markers; background/promoted calls return `jobId` and initial output delta.

#### Token effect

Underlying executor caps (`maxOutputBytes: 64000` per stream in `bash-local`) and `ctx.jobs` ring retention bound inline stdout/stderr output while spilling overflows to files, avoiding unbounded terminal dumps in prompt history.

#### KV Cache effect

The `tool:bash` prompt section and `bash` parameter schema remain static while `ctx.jobs` and `ctx.shell` compositions stay unchanged, preserving prompt prefix caching across turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Each invocation spawns a fresh `bash -c` process; `cd` and shell variables do not persist across calls (`tool-bash` cannot be mounted together with `tool-bash-persistent` without a `bash` tool name collision).
- Calling `run_in_background: true` without `ctx.jobs` + `@game-agent/tool-jobs` throws `ToolContextUnavailableError`, and if `ctx.jobs` refuses admission at start (e.g., per-owner concurrency limit or missing controller), a foreground call falls back to executor deadline kill without promotion.
- `ctx.shell.sandboxMode !== undefined` requires `ctx.sandboxPolicy` at plugin load time, failing immediately if absent.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
