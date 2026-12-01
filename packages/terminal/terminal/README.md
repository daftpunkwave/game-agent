---
description: "ctx.terminals TerminalSessionService registry managing owner-scoped PTY sessions, backend registration, exclusive sends, reads, signals, and cleanup."
kind: "package-reference"
---

# @game-agent/terminal

English | [中文](README.zh.md)

## Summary

`@game-agent/terminal` provides `ctx.terminals` (`TerminalSessionService`), an in-process registry for replaceable persistent PTY backends (`TerminalBackend`). It mints `TerminalSessionId` values, enforces exact `Agent` ownership across `spawn()`, `startSend()`, `read()`, `signal()`, `kill()`, and `list()`, tracks pending spawns without publication gaps (`hasOwnerActivity()`), enforces one active send per session (`SEND_ACTIVE`), and awaits backend quiescence on owner or service disposal. Mount a backend such as `@game-agent/terminal-bash` to supply a session type (`'shell'`).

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

Mount `@game-agent/terminal` alongside a backend plugin (`@game-agent/terminal-bash`) when tools or host controllers create persistent PTY sessions.

### When to choose it

Mount `@game-agent/terminal` whenever `@game-agent/tool-bash-persistent`, `@game-agent/tool-pwsh-persistent`, or terminal API controllers inject `terminals`. It owns session lifecycle and authorization while delegating PTY spawning and terminal emulation to registered `TerminalBackend` providers.

### Minimal configuration

`TerminalSessionService` takes no plugin `Config`; mount it directly:

```yaml
- id: terminal
  name: '@game-agent/terminal'
```

See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), and [`src/error.ts`](src/error.ts) for `TerminalSessionService`, `TerminalBackend`, and all 15 `TerminalErrorCode` values.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Effect-scoped backends and exact-owner isolation**: `registerBackend()` binds each `TerminalBackend` to its calling context fiber (`DUPLICATE_BACKEND` on collision). Sessions record exact `Agent` references (`FOREIGN_SESSION` on cross-agent access, `DUPLICATE_NAME` on live or pending owner-name collisions).
- **Gap-free spawn and rollback**: `spawn()` reserves both optional session name and a `PendingSpawn` slot before awaiting `backend.spawn()`, so `hasOwnerActivity(owner)` stays true across the spawn window and `owner.onDispose()` cancels unpublished setup or rolls back published sessions (`TerminalBackendCleanupError` with `CLEANUP_FAILED` if cleanup fails).
- **Exclusive send and awaited close**: `startSend()` permits one active `TerminalSendOperation` per session (`SEND_ACTIVE`), while `kill()` and `disposeAll()` coalesce concurrent closes on `record.closing` and await full backend quiescence.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TerminalSessionService` (`ctx.terminals`), `TerminalSessionId()`, ownership checks, and disposal |
| [`src/types.ts`](src/types.ts) | `TerminalBackend`, `TerminalBackendSession`, `TerminalSendOperation`, `TerminalWaitReason`, and `TerminalSignal` |
| [`src/error.ts`](src/error.ts) | `TerminalErrorCode` (15 codes), `TerminalError`, and `TerminalBackendCleanupError` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Terminal Group Overview](../README.md) — introduces the `terminal/` group.
- [`@game-agent/terminal-bash`](../terminal-bash/README.md) — local `bash`/`pwsh` `TerminalBackend` registering type `'shell'`.
- [`@game-agent/tool-bash-persistent`](../../shell/tool-bash-persistent/README.md) — consumes `ctx.terminals` for stateful `bash` calls.
- [`@game-agent/tool-pwsh-persistent`](../../shell/tool-pwsh-persistent/README.md) — consumes `ctx.terminals` for stateful `pwsh` calls.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash-persistent` and `@game-agent/tool-pwsh-persistent`: `TerminalSessionService` provides isolated per-agent PTY sessions, scrollback pagination (`read()`), and `TerminalError` diagnostics without registering tools or prompts directly.

#### KV Cache effect

None directly; `@game-agent/terminal` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- Registers no built-in PTY backend; spawning fails with `NO_BACKEND` unless a backend plugin such as `@game-agent/terminal-bash` is also mounted.
- Allows at most one active `startSend()` operation per PTY session (`SEND_ACTIVE` rejects overlapping sends on the same session).
- Sessions are strictly in-memory and tied to a live `Agent` instance; they are closed on agent or service disposal and cannot survive process restart.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
