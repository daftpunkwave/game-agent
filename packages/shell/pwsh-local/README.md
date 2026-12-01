---
description: "PwshLocalExecutor provider implementing ctx.shell via pwsh -NoLogo -NoProfile -NonInteractive -Command over ctx.subprocess with UTF-8 pinning."
kind: "package-reference"
---

# @game-agent/pwsh-local

English | [中文](README.zh.md)

## Summary

`@game-agent/pwsh-local` implements `ctx.shell` (`PwshLocalExecutor`) by spawning PowerShell (`-NoLogo -NoProfile -NonInteractive -Command <ENCODING_PREAMBLE><command>`) over `ctx.subprocess`. It probes PowerShell 7, `PATH` entries (including Microsoft Store aliases), and Windows PowerShell 5.1 when `pwshPath` is omitted, prepends a UTF-8 output preamble for legacy Windows PowerShell, sets `NO_COLOR=1` and pager overrides, and shares volatile timeout/output/spill budgets with `@game-agent/bash-local`. `PwshLocalExecutor` performs no sandboxing (`sandboxMode` is `undefined`); mount `@game-agent/pwsh-sandbox` on Windows profiles needing ACL confinement.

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

Mount `@game-agent/pwsh-local` alongside `@game-agent/subprocess` when PowerShell commands should execute locally without sandbox confinement.

### When to choose it

Choose `@game-agent/pwsh-local` only in trusted Windows or cross-platform PowerShell environments without OS sandboxing, or as the base class extended by `@game-agent/pwsh-sandbox`. For confined Windows deployments (such as `@game-agent/base` on `win32`), mount `@game-agent/pwsh-sandbox` instead.

### Minimal configuration

All `Config` fields are live (`Volatile`) and optional; omit `pwshPath` to auto-detect `pwsh.exe` or `powershell.exe`:

```yaml
- id: pwsh-local
  name: '@game-agent/pwsh-local'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

| Field | Type | Default | Description |
|---|---|---|---|
| `cwd` | `string \| undefined` (volatile) | `undefined` (uses `process.cwd()` at resolve) | Default working directory when `request.workdir` is omitted. |
| `timeoutMs` | `number` (volatile) | `120000` | Default foreground timeout in milliseconds. |
| `maxTimeoutMs` | `number` (volatile) | `600000` | Maximum allowed per-call timeout override. |
| `maxOutputBytes` | `number` (volatile) | `64000` | Per-stream in-memory tail cap before spilling to temp files. |
| `maxSpillBytes` | `number` (volatile) | `67108864` (64 MiB) | Per-stream spill-file byte cap. |
| `graceMs` | `number` (volatile) | `3000` | Kill escalation grace period in milliseconds (at most `MAX_TIMER_DELAY_MS`). |
| `pwshPath` | `string \| undefined` (volatile) | `undefined` (resolved via `resolvePwshPath()`) | Explicit PowerShell executable overriding automatic Windows/PATH probing. |

See [`src/index.ts`](src/index.ts) and [`src/resolve.ts`](src/resolve.ts) for `PwshLocalExecutor`, `ENCODING_PREAMBLE`, and `candidatePwshPaths()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Executable resolution**: [`src/resolve.ts`](src/resolve.ts) probes `ProgramFiles\PowerShell\7\pwsh.exe`, `PATH` directories (using `lstatSync` so Microsoft Store execution aliases resolve without `EACCES`), and `WindowsPowerShell\v1.0\powershell.exe` on `win32`, falling back to bare `pwsh`. Changing volatile `pwshPath` triggers re-resolution on the next `pwshPath` read.
- **UTF-8 output pinning and environment**: `argv()` prepends `ENCODING_PREAMBLE` (`[Console]::OutputEncoding = ...; $OutputEncoding = ...; `) on line 1 so Windows PowerShell 5.1 does not emit OEM code-page bytes into UTF-8 subprocess streams. `ENV_OVERRIDES` omits POSIX `TERM=dumb` and sets `NO_COLOR=1`, `PAGER=cat`, and `GIT_PAGER=cat`.
- **Subclass hook**: Protected `argv()` and `executeArgv()` let `@game-agent/pwsh-sandbox` wrap the exact `pwsh` command vector through `ctx.sandbox.confine()`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PwshLocalExecutor` (`inject = ['subprocess']`), `Config`, `ENCODING_PREAMBLE`, `ENV_OVERRIDES`, and `executeArgv()` |
| [`src/resolve.ts`](src/resolve.ts) | Dependency-free `candidatePwshPaths()` and `resolvePwshPath()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `pwsh-local` with `pwsh-sandbox` and `bash-local`.
- [`@game-agent/shell`](../shell/README.md) — `ShellExecutor` service contract implemented here.
- [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.md) — subclasses `PwshLocalExecutor` to confine commands via `ctx.sandbox`.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — owns child process groups, output spill, and termination escalation.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-pwsh`: ensures UTF-8 stream output, disables ANSI colors/pagers, enforces timeout/output caps, and supplies incremental stdout/stderr reads.

#### KV Cache effect

None directly; `@game-agent/pwsh-local` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/resolve.ts`](src/resolve.ts):

- Performs no OS sandboxing (`sandboxMode` is `undefined` and `ShellExecSpec.sandboxPolicy` is ignored).
- Every `execute()` starts a fresh PowerShell process, so directory changes and `$env:` assignments do not persist across calls (use `@game-agent/tool-pwsh-persistent` for stateful sessions).
- Prepending `ENCODING_PREAMBLE` on line 1 preserves line numbers for multi-line scripts, but line 1 syntax errors report after the injected preamble statements.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
