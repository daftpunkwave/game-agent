---
description: "LocalSubprocessRuntime implementing ctx.subprocess with Linux systemd scopes, Windows Job containment, output spill, and lazy node-pty terminals."
kind: "package-reference"
---

# @game-agent/subprocess-local

English | [中文](README.zh.md)

## Summary

`@game-agent/subprocess-local` implements `ctx.subprocess` (`LocalSubprocessRuntime`) on the host OS. It spawns ordinary processes inside Linux user-systemd scopes or Windows Job Objects (falling back with a one-time warning when native range ownership is unavailable, as on macOS), scrubs parent credentials, captures bounded stdout/stderr tails with optional spill files (`./output`), allocates `node-pty` terminals lazily (`SUBPROCESS_PTY_UNAVAILABLE` if unloadable), and terminates all live ranges on service disposal or host `exit`. It exposes no plugin `Config` because callers pass explicit specs.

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

Mount `@game-agent/subprocess-local` in any local runtime profile (`@game-agent/base` mounts it under id `subprocess`) to provide `ctx.subprocess`.

### When to choose it

Choose `@game-agent/subprocess-local` whenever commands, ripgrep searches, MCP stdio servers, or PTY terminals run directly on the host OS. Swap it only when processes execute over a remote worker or VM boundary.

### Minimal configuration

`LocalSubprocessRuntime` takes no plugin `Config`; mount the class directly:

```yaml
- id: subprocess
  name: '@game-agent/subprocess-local'
```

See [`src/index.ts`](src/index.ts), [`src/output.ts`](src/output.ts), and [`src/bin.ts`](src/bin.ts) for `LocalSubprocessRuntime`, `./output` (`OutputCollector`), and the private `./runner` entry.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Platform-selected managed ranges**: `LinuxScopeSelector` probes `systemd-run --user` + the private `linux-execve` bootstrap once (re-probing only if a scope fails before target exec), while Windows probes `probeWindowsJob()` and spawns through the private `@game-agent/subprocess-local/runner` (`spawn-runner.ts`) backed by `@game-agent/win32-process` Job Objects. Unsupported hosts (such as macOS) fall back to process-group/tree teardown with a one-time warning.
- **Output collection and spill files**: [`src/output.ts`](src/output.ts) retains bounded UTF-8 tails in memory, streams full output to private temp spill files when configured (`SubprocessCollect.spill`), and drains lingering descriptors up to `graceMs`.
- **Terminals and shell activity**: [`src/terminal.ts`](src/terminal.ts) loads `node-pty` lazily (enabling `useConptyDll: true` on `win32`), pairs OS process-table inspection (`process-inspector.ts` / `windows-inspector.ts`) with private shell-activity files (`shell-activity.ts`), and awaits full session termination on `terminate()`.
- **Disposal and host-exit safety**: Service disposal sends termination across all live handles and terminals and awaits `waitForExit()`; a synchronous `process.prependListener('exit', ...)` handler force-stops surviving ranges on abrupt exit.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSubprocessRuntime` service (`resolveExecutable`, `spawn`, `terminalEnvironment`, `spawnTerminal`, teardown) |
| [`src/spawn.ts`](src/spawn.ts), [`src/managed-owner.ts`](src/managed-owner.ts) | Ordinary subprocess spawn, stdio wiring, staged `TERM`→`KILL` / `taskkill`, and owner binding |
| [`src/output.ts`](src/output.ts) | `./output` `OutputCollector`, bounded tail retention, and private temp spill files |
| [`src/linux-scope.ts`](src/linux-scope.ts), [`src/linux-scope-selector.ts`](src/linux-scope-selector.ts), [`src/linux-execve.ts`](src/linux-execve.ts) | Linux user-systemd scope launcher, probe cache, and lazy `execve` bootstrap |
| [`src/windows-job.ts`](src/windows-job.ts), [`src/spawn-runner.ts`](src/spawn-runner.ts), [`src/runner-launch.ts`](src/runner-launch.ts), [`src/runner-protocol.ts`](src/runner-protocol.ts), [`src/control-spawn.ts`](src/control-spawn.ts), [`src/bin.ts`](src/bin.ts) | Private `./runner` launcher, Windows Job Object runner, and closed IPC protocol |
| [`src/terminal.ts`](src/terminal.ts), [`src/process-inspector.ts`](src/process-inspector.ts), [`src/windows-inspector.ts`](src/windows-inspector.ts), [`src/shell-activity.ts`](src/shell-activity.ts) | Lazy `node-pty` terminal handle, foreground/process-table inspection, and shell-activity hooks |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Subprocess Group Overview](../README.md) — compares `subprocess-local` with `subprocess` and `win32-process`.
- [`@game-agent/subprocess`](../subprocess/README.md) — `SubprocessRuntime` seam, `scrubbedParentEnv()`, and `./control`.
- [`@game-agent/win32-process`](../win32-process/README.md) — low-level Win32 Job Object and stdio primitives used by Windows spawns.
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.md) — consumes `spawnTerminal()` to host persistent interactive shells.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash`, `@game-agent/tool-pwsh`, `@game-agent/tool-fs-search`, and `@game-agent/terminal-bash`: governs child credential scrubbing, output spill paths, and process-tree cleanup without adding model prompts directly.

#### KV Cache effect

None directly; `@game-agent/subprocess-local` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- On macOS (`darwin`) and hosts where `systemd-run --user` or Windows Job runners are unavailable, `LocalSubprocessRuntime` falls back with a warning to weaker process-group/tree teardown where detached grandchildren can escape `waitForExit()`.
- On Windows (`win32`), `node-pty` ConPTY terminals run outside Windows Job containment (`kind === 'terminal'` uses fallback mode).
- Requires `node-pty` native binaries to be loadable at runtime for `spawnTerminal()`; missing binaries fail with `SubprocessError` (`SUBPROCESS_PTY_UNAVAILABLE`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
