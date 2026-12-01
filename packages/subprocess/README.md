---
description: "The subprocess package group: abstract ctx.subprocess seam, local scrubbed process/PTY runner, and low-level Win32 process primitives."
kind: "package-group"
---

# subprocess/ — Process Seam, Local Runner, and Win32 Primitives

English | [中文](README.zh.md)

## Summary

The `subprocess/` package group isolates child-process spawning, environment scrubbing, managed process-tree termination, bounded spill-backed output capture, and terminal allocation behind `ctx.subprocess`. `@game-agent/subprocess` defines the abstract `SubprocessRuntime` seam, `scrubbedParentEnv()`, `SubprocessError` codes, and the inherited `./control` channel protocol. `@game-agent/subprocess-local` implements that seam on the host OS using Linux user-systemd scopes, Windows Job Objects, and lazy `node-pty` terminals. `@game-agent/win32-process` is a standalone library of `koffi`-backed Win32 process, stdio, and Job Object primitives consumed by `subprocess-local` and `sandbox-windows-acl`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three packages separate the abstract `ctx.subprocess` contract, the host-OS runtime provider, and the low-level Win32 bindings library:

| Package | Kind / Key | Role |
|---|---|---|
| [`subprocess/`](subprocess/README.md) | `ctx.subprocess` | Abstract `SubprocessRuntime` service, `scrubbedParentEnv()`, `./control` channel, and `SubprocessError` |
| [`subprocess-local/`](subprocess-local/README.md) | `LocalSubprocessRuntime` (`ctx.subprocess`) | Local provider with Linux systemd scopes, Windows Job runner, spill-backed capture, and `node-pty` terminals |
| [`win32-process/`](win32-process/README.md) | Library | Lazy `koffi` Win32 process, stdio, command-line quoting, and Job Object primitives |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — connects `ctx.subprocess` with `shell`, `sandbox`, `fs`, and `terminal`.
- [`@game-agent/bash-local`](../shell/bash-local/README.md) and [`@game-agent/pwsh-local`](../shell/pwsh-local/README.md) — shell executors running on top of `ctx.subprocess`.
- [`@game-agent/sandbox-windows-acl`](../sandbox/sandbox-windows-acl/README.md) — consumes `@game-agent/win32-process` for Windows restricted-token spawning.
- [`@game-agent/terminal-bash`](../terminal/terminal-bash/README.md) — uses `ctx.subprocess.spawnTerminal()` for persistent PTY sessions.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
