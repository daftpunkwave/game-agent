---
description: "The terminal package group: owner-scoped ctx.terminals PTY session registry and local bash/pwsh PTY backend."
kind: "package-group"
---

# terminal/ — Persistent PTY Sessions and Local Backend

English | [中文](README.zh.md)

## Summary

The `terminal/` package group provides owner-scoped persistent pseudo-terminal (PTY) sessions for **game-agent**. `@game-agent/terminal` defines `TerminalSessionService` (`ctx.terminals`), owning session identities (`TerminalSessionId`), backend registration, strict per-`Agent` authorization, exclusive interactive sends, scrollback reads, foreground signals, and awaited cleanup. `@game-agent/terminal-bash` registers the local `'shell'` backend over `ctx.subprocess.spawnTerminal()`, `@xterm/headless`, and `ctx.sandboxPolicy`, supporting both `bash` and `pwsh` dialects.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Two packages separate the owner-scoped PTY registry service from the local interactive shell backend:

| Package | Kind / Key | Role |
|---|---|---|
| [`terminal/`](terminal/README.md) | `ctx.terminals` | `TerminalSessionService` registry, `TerminalBackend` contract, and `TerminalError` codes |
| [`terminal-bash/`](terminal-bash/README.md) | `terminal-bash` | Local `bash` and `pwsh` PTY backend over `ctx.subprocess`, `@xterm/headless`, and `ctx.sandboxPolicy` |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — maps `ctx.terminals` alongside `ctx.subprocess`, `ctx.shell`, and `ctx.sandbox`.
- [`@game-agent/subprocess`](../subprocess/subprocess/README.md) — supplies `spawnTerminal()` used by `@game-agent/terminal-bash`.
- [`@game-agent/tool-bash-persistent`](../shell/tool-bash-persistent/README.md) and [`@game-agent/tool-pwsh-persistent`](../shell/tool-pwsh-persistent/README.md) — model-facing persistent shell tools over `ctx.terminals`.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
