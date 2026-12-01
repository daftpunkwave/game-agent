---
description: "LocalBashExecutor provider implementing ctx.shell via bash -c over ctx.subprocess with volatile timeout and spill budgets."
kind: "package-reference"
---

# @game-agent/bash-local

English | [中文](README.zh.md)

## Summary

`@game-agent/bash-local` implements `ctx.shell` (`LocalBashExecutor`) by executing `bash -c <command>` in managed child process ranges over `ctx.subprocess`. It applies live (`Volatile`) defaults and bounds for working directory, timeouts, memory output caps, spill caps, and kill grace periods, injects non-interactive environment overrides (`NO_COLOR=1`, `TERM=dumb`, `PAGER=cat`, `GIT_PAGER=cat`), and drives fused timeout/abort deadlines with first-cause classification. `LocalBashExecutor` performs no sandboxing (`sandboxMode` is `undefined`); mount `@game-agent/bash-sandbox` instead when OS confinement is required.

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

Mount `@game-agent/bash-local` alongside `@game-agent/subprocess` when POSIX `bash` commands should run locally without sandbox confinement.

### When to choose it

Choose `@game-agent/bash-local` only in trusted local environments without OS sandboxing, or as the base class extended by `@game-agent/bash-sandbox`. For confined POSIX deployments (including `@game-agent/base` off Windows), mount `@game-agent/bash-sandbox` instead.

### Minimal configuration

All `Config` fields are live (`Volatile`) and optional with defaults:

```yaml
- id: bash-local
  name: '@game-agent/bash-local'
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

See [`src/index.ts`](src/index.ts) for `LocalBashExecutor`, `ENV_OVERRIDES`, and `assertServiceableBashConfig()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Subprocess delegation and live config**: `resolve()` validates `Config` via `assertServiceableBashConfig()` and clamps `timeoutMs`, while `execute()` spawns `['bash', '-c', spec.command]` through `ctx.subprocess` so running background handles stay managed by `ctx.subprocess` even if the executor reloads.
- **Environment layering**: `spawnSpec()` builds `{ ...ENV_OVERRIDES, ...spec.env, ...spec.gameAgentEnv }` so managed `GAME_AGENT_*` facts outrank caller entries while `ctx.subprocess` scrubs host credentials and ambient `GAME_AGENT_*` values.
- **Fused deadline and subclass hook**: `executeArgv()` is `protected` so `@game-agent/bash-sandbox` can swap `['bash', '-c', command]` for a confined runner argv while preserving `BASH_TIMEOUT` vs caller abort classification, stream collection, and `onProcessDone` hooks.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalBashExecutor` (`inject = ['subprocess']`), `Config`, `ENV_OVERRIDES`, and `executeArgv()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `bash-local` with `bash-sandbox`, `pwsh-local`, and shell tools.
- [`@game-agent/shell`](../shell/README.md) — `ShellExecutor` service contract implemented here.
- [`@game-agent/bash-sandbox`](../bash-sandbox/README.md) — subclasses `LocalBashExecutor` to wrap commands through `ctx.sandbox`.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — owns child process groups, output spill, and termination escalation.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash`: sets `NO_COLOR=1`, `TERM=dumb`, `PAGER=cat`, `GIT_PAGER=cat`, enforces output and timeout caps, and provides incremental stdout/stderr reads.

#### KV Cache effect

None directly; `@game-agent/bash-local` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Performs no OS sandboxing (`sandboxMode` is `undefined` and `sandboxPolicy` on `ShellExecSpec` is ignored).
- Every `execute()` starts a fresh `bash -c` process, so `cd` and exported shell variables do not persist across calls (use `@game-agent/tool-bash-persistent` for stateful shells).
- Requires a `bash` binary resolvable via `PATH` in the `ctx.subprocess` execution world.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
