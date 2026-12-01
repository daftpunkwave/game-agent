---
description: "The shell package group: abstract ctx.shell seam, managed GAME_AGENT_* shell environment, local and sandboxed bash/pwsh executors, and model tools."
kind: "package-group"
---

# shell/ — Shell Seam, Environment, Executors, and Tools

English | [中文](README.zh.md)

## Summary

The `shell/` package group provides non-interactive and persistent command execution for **game-agent**. `@game-agent/shell` defines the abstract `ShellExecutor` service (`ctx.shell`) and `parseExitStatus()`, while `@game-agent/shell-env` owns the `ctx.shellEnv` registry of trusted `GAME_AGENT_*` variables. `@game-agent/bash-local`, `@game-agent/bash-sandbox`, `@game-agent/pwsh-local`, and `@game-agent/pwsh-sandbox` back `ctx.shell` over `ctx.subprocess` and optional `ctx.sandbox`. On top, `@game-agent/tool-bash` and `@game-agent/tool-pwsh` expose fresh-process shell tools with optional `ctx.jobs` promotion, whereas `@game-agent/tool-bash-persistent` and `@game-agent/tool-pwsh-persistent` expose stateful PTY shells over `ctx.terminals`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Ten packages separate the `ctx.shell` contract, `GAME_AGENT_*` environment registry, fresh-process executors, and fresh or persistent model tools:

| Package | Kind / Key | Role |
|---|---|---|
| [`shell/`](shell/README.md) | `ctx.shell` | Abstract `ShellExecutor` service contract, `ShellExecRequest`/`ShellRunResult` types, and `parseExitStatus()` |
| [`shell-env/`](shell-env/README.md) | `ctx.shellEnv` | Managed `GAME_AGENT_*` environment registry with built-in facts and effect-scoped contributors |
| [`bash-local/`](bash-local/README.md) | `LocalBashExecutor` (`ctx.shell`) | Unconfined local `bash -c` executor over `ctx.subprocess` with volatile budgets |
| [`bash-sandbox/`](bash-sandbox/README.md) | `SandboxBashExecutor` (`ctx.shell`) | Sandbox-enforcing `LocalBashExecutor` subclass confining `bash -c` via `ctx.sandbox` |
| [`pwsh-local/`](pwsh-local/README.md) | `PwshLocalExecutor` (`ctx.shell`) | Unconfined local `pwsh -Command` executor over `ctx.subprocess` with UTF-8 preamble |
| [`pwsh-sandbox/`](pwsh-sandbox/README.md) | `SandboxPwshExecutor` (`ctx.shell`) | Sandbox-enforcing `PwshLocalExecutor` subclass confining `pwsh` via `ctx.sandbox` |
| [`tool-bash/`](tool-bash/README.md) | `tool-bash` | Model-facing fresh-process `bash` tool over `ctx.shell` with `ctx.jobs` and escalation support |
| [`tool-pwsh/`](tool-pwsh/README.md) | `tool-pwsh` | Model-facing fresh-process `pwsh` tool over `ctx.shell` with Windows sandbox notes |
| [`tool-bash-persistent/`](tool-bash-persistent/README.md) | `tool-bash-persistent` | Owner-scoped stateful `bash` tool over `ctx.terminals` persisting `cwd` and env across calls |
| [`tool-pwsh-persistent/`](tool-pwsh-persistent/README.md) | `tool-pwsh-persistent` | Owner-scoped stateful `pwsh` tool over `ctx.terminals` persisting `cwd` and env across calls |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — connects `ctx.shell`, `ctx.sandbox`, `ctx.subprocess`, `ctx.terminals`, and `ctx.jobs`.
- [`@game-agent/subprocess`](../subprocess/subprocess/README.md) — spawns and terminates managed child process ranges for `bash-local` and `pwsh-local`.
- [`@game-agent/terminal`](../terminal/terminal/README.md) — provides the owner-scoped `ctx.terminals` PTY service used by persistent shell tools.
- [`@game-agent/jobs`](../jobs/jobs/README.md) — tracks background and timeout-promoted commands for `tool-bash` and `tool-pwsh`.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
