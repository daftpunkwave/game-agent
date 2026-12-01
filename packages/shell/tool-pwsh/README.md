---
description: "Model-facing pwsh tool over ctx.shell supporting Windows PowerShell execution, background promotion via ctx.jobs, and Windows sandbox escalation."
kind: "package-reference"
---

# @game-agent/tool-pwsh

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-pwsh` registers the model-facing `pwsh` tool over `ctx.shell`, `ctx.shellEnv`, `ctx.workingDirectory`, and `ctx.systemPrompt`, serving as the PowerShell twin of `@game-agent/tool-bash`. Commands execute in fresh `pwsh -Command` processes with `$env:GAME_AGENT_*` variables and session working directory resolution. Like `tool-bash`, it supports `run_in_background` and `promoteOnTimeout` when `ctx.jobs` is composed, and advertises `sandbox_permissions` / `justification` plus Windows `ConstrainedLanguage` and named-pipe guidance when `ctx.shell.sandboxMode` is defined.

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

Mount `@game-agent/tool-pwsh` alongside a PowerShell `ctx.shell` provider (`@game-agent/pwsh-sandbox` or `@game-agent/pwsh-local`), `@game-agent/shell-env`, and optionally `@game-agent/jobs` + `@game-agent/tool-jobs`.

### When to choose it

Choose `@game-agent/tool-pwsh` on Windows (`win32`) deployments (as `@game-agent/base` mounts when `process.platform === 'win32'`) needing fresh-process PowerShell commands with background promotion and Windows sandbox escalation. Choose `@game-agent/tool-pwsh-persistent` for a stateful PTY PowerShell session across calls, or `@game-agent/tool-bash` on POSIX hosts.

### Minimal configuration

`@game-agent/base` mounts `tool-pwsh` enabled on `win32` with defaults (`enableRunInBackground: true`, `promoteOnTimeout: true`):

```yaml
- id: tool-pwsh
  name: '@game-agent/tool-pwsh'
  config:
    enableRunInBackground: true
    promoteOnTimeout: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `enableRunInBackground` | `boolean` | `true` | Expose `run_in_background` when `ctx.jobs` is composed; `false` removes it and rejects `run_in_background: true`. |
| `promoteOnTimeout` | `boolean` | `true` | Promote timed-out foreground commands into `ctx.jobs` background jobs instead of killing them (requires `ctx.jobs` and `enableRunInBackground: true`). |

See [`src/index.ts`](src/index.ts), [`src/background.ts`](src/background.ts), and [`src/render.ts`](src/render.ts) for schemas, `JobKindMap['pwsh']`, and PowerShell output rendering.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **PowerShell dialect and mirror of `tool-bash`**: Uses the same dynamic `ctx.inject(['jobs'], ...)` registration swap, `ctx.jobs.start({ kind: 'pwsh', ... })` wait/promotion flow, and `ctx.shellEnv.collect(exec)` overlay as `@game-agent/tool-bash`, while accepting native Windows `workdir` resolution via `path.resolve()`.
- **Windows sandbox guidance in schema**: When `ctx.shell.sandboxMode` is defined, `pwshDescription(true)` adds guidance explaining `ConstrainedLanguage` mode under `read-only`, `FullLanguage` under `workspace-write`, and named-pipe `EPERM` boundaries when spawning piped child processes inside the Windows ACL sandbox.
- **Result rendering**: [`src/render.ts`](src/render.ts) formats stdout, `--- stderr ---`, spill locators, `[exit code: N]`, and `[sandbox: ...]` markers compatible with `@game-agent/shell`'s `parseExitStatus()`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), validation, `JobKindMap` augmentation, and `pwsh` tool |
| [`src/background.ts`](src/background.ts) | `processJob()`, `processSources()`, `processOutcome()`, and `ringDelta()` bridging `ShellExecution` to `ctx.jobs` |
| [`src/render.ts`](src/render.ts) | `renderPwshResult()`, `renderPwshPromoted()`, and `renderPwshJobRead()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `tool-pwsh`, `tool-pwsh-persistent`, and `tool-bash`.
- [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.md) — confining PowerShell `ctx.shell` provider paired with `tool-pwsh`.
- [`@game-agent/shell`](../shell/README.md) — `ctx.shell` contract and `parseExitStatus()`.
- [`@game-agent/tool-jobs`](../../jobs/tool-jobs/README.md) — `job_output`, `job_list`, and `job_kill` tools managing promoted or background `pwsh` jobs.

-----

<a id="model-experience"></a>
## Model Experience

### `pwsh`

#### What the model sees

The model sees the `pwsh` tool (`description`, `command`, optional `timeoutMs`, `workdir`, conditional `run_in_background`, and conditional `sandbox_permissions` / `justification`) plus the `tool:pwsh` `ctx.systemPrompt` section explaining `[exit code: N]` markers and Windows force-kill exit `1` semantics. Under a confining executor, the tool description also documents `ConstrainedLanguage` limits and named-pipe `EPERM` boundaries.

#### Token effect

Executor output caps (`maxOutputBytes: 64000` per stream in `pwsh-local`) and `ctx.jobs` ring limits bound inline command output and offload overflows to spill files.

#### KV Cache effect

The `tool:pwsh` prompt section and `pwsh` parameter schema remain static while `ctx.jobs` and `ctx.shell` compositions stay unchanged, preserving prompt prefix caching across turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Each invocation spawns a fresh `pwsh -Command` process; directory changes and `$env:` assignments do not persist across calls (`tool-pwsh` shares the `pwsh` tool name with `tool-pwsh-persistent`, so they cannot be composed together).
- Unlike `tool-bash` (which skips pairing validation when repeating `effectiveMode`), `validatePwshArgs()` delegates directly to `validateEscalationArgs()`, requiring a valid `sandbox_permissions` + `justification` pair whenever `sandbox_permissions` is supplied.
- On Windows, `pwshDescription(true)` assumes any confining `ctx.shell` behaves like the Windows ACL sandbox (`ConstrainedLanguage` in `read-only`, named-pipe `EPERM` on child piped stdio); a non-Windows sandboxed `pwsh` composition would inherit that Windows wording.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
