---
description: "Local bash and pwsh PTY backend plugin registering on ctx.terminals over ctx.subprocess.spawnTerminal, @xterm/headless, and ctx.sandboxPolicy."
kind: "package-reference"
---

# @game-agent/terminal-bash

English | [中文](README.zh.md)

## Summary

`@game-agent/terminal-bash` registers `BashTerminalBackend` on `ctx.terminals` (default type `'shell'`) to host persistent `bash` or `pwsh` interactive PTY sessions. It spawns terminals through `ctx.subprocess.spawnTerminal()`, confines startup argv through `ctx.sandbox` when `ctx.sandboxPolicy` resolves to `read-only` or `workspace-write`, injects OSC `133;D;` prompt readiness markers, sanitizes terminal control sequences with `@xterm/headless`, and fences mid-session `sandbox/mode` changes while PTYs remain active.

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

Mount `@game-agent/terminal-bash` alongside `terminals`, `sandboxPolicy`, `subprocess`, and `workingDirectory` to back persistent shell sessions.

### When to choose it

Mount `@game-agent/terminal-bash` when `@game-agent/tool-bash-persistent`, `@game-agent/tool-pwsh-persistent`, or terminal API controllers need a local `bash` or `pwsh` PTY backend. Select `shellDialect: 'pwsh'` on Windows or PowerShell profiles; omit `shellDialect` for `/bin/bash`.

### Minimal configuration

`Config` defaults to `backendType: 'shell'` and `shellDialect: 'bash'`; set `shellDialect: 'pwsh'` when hosting persistent PowerShell:

```yaml
- id: terminal-bash
  name: '@game-agent/terminal-bash'
  config:
    backendType: shell
    shellDialect: bash
```

| Field | Type | Default | Description |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | Backend key registered on `ctx.terminals`. |
| `shellDialect` | `'bash' \| 'pwsh'` | `'bash'` | Dialect selecting default `shellPath`, `shellArgs`, and prompt bootstrap. |
| `shellPath` | `string` | `'/bin/bash'` or `resolvePwshPath()` | Explicit interactive shell executable overriding the dialect default. |
| `shellArgs` | `string[]` | `['--noprofile', '--norc', '-i']` or `['-NoLogo', '-NoProfile']` | Explicit shell arguments overriding the dialect default. |
| `rows` / `cols` | `number` | `40` / `160` | Initial PTY viewport dimensions. |
| `scrollbackLines` / `scrollbackMaxBytes` | `number` | `10000` / `4194304` (4 MiB) | Bounded logical scrollback line and UTF-8 byte retention caps. |
| `maxReadBytes` | `number` | `262144` (256 KiB) | Maximum bytes returned by one `read()` or settled viewport (must not exceed `scrollbackMaxBytes`). |
| `pollIntervalMs` / `exactProbeAfterMs` | `number` | `50` / `150` | Readiness polling cadence and delay before exact OS foreground probes. |
| `idleSilenceMs` / `handoffGraceMs` / `promptTailGraceMs` | `number` | `3000` / `500` / `0` | Silence and prompt-marker grace windows before settling `inferred_idle`. |
| `timeoutMs` / `disposeGraceMs` | `number` | `30000` / `3000` | Absolute bound per send / `pwsh` startup, and `TERM`→`KILL` teardown grace. |

See [`src/config.ts`](src/config.ts) and [`src/index.ts`](src/index.ts) for all 16 `Config` fields and validation invariants.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Dialect setup and sandboxed argv**: `spawnArgv()` resolves `ctx.sandboxPolicy.resolve({ session })`; non-`danger-full-access` modes require `ctx.sandbox` (`NO_SANDBOX` otherwise) and confine `[shellPath, ...shellArgs]`. `bash` uses `PS1` + `PROMPT_COMMAND` to emit OSC `133;D;$?` markers, while `pwsh` writes `ENCODING_PREAMBLE + PWSH_PROMPT_SETUP` interactively until `stdin_read` readiness.
- **Sandbox-mode fence**: `ensureSandboxModeFence()` hooks `internal/dispatch` for `session/event` (`sandbox/mode`) and rejects any mode change while `ctx.terminals.hasOwnerActivity(owner)` is true, preventing a live confined PTY from silently continuing under a changed policy.
- **Headless emulation and sanitization**: [`src/session.ts`](src/session.ts) feeds PTY output into lazy `@xterm/headless` (answering terminal protocol queries like CPR/DA back to the PTY), strips ANSI/OSC controls via [`src/sanitize.ts`](src/sanitize.ts), detects `CONTROLLED_PROMPT` + `inspectForeground()` / `inspectActivity()`, and retains bounded scrollback in `BoundedTextBuffer`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `BashTerminalBackend`, `apply()`, `PWSH_PROMPT_SETUP`, and `ensureSandboxModeFence()` |
| [`src/config.ts`](src/config.ts) | `Config` schema, `ShellDialect`, `resolveConfig()`, and `validateConfig()` |
| [`src/session.ts`](src/session.ts) | `LocalPtySession`, lazy `@xterm/headless` replies, `BoundedTextBuffer`, and readiness probing |
| [`src/sanitize.ts`](src/sanitize.ts) | `PROMPT_MARKER_PREFIX`, `CONTROLLED_PROMPT`, and `TerminalSanitizer` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Terminal Group Overview](../README.md) — pairs `terminal-bash` with `ctx.terminals`.
- [`@game-agent/terminal`](../terminal/README.md) — `TerminalSessionService` and `TerminalErrorCode` (`NO_SANDBOX`, `STARTUP_TIMEOUT`, `STARTUP_EXITED`).
- [`@game-agent/subprocess-local`](../../subprocess/subprocess-local/README.md) — implements `spawnTerminal()` using lazy `node-pty`.
- [`@game-agent/tool-bash-persistent`](../../shell/tool-bash-persistent/README.md) and [`@game-agent/tool-pwsh-persistent`](../../shell/tool-pwsh-persistent/README.md) — model tools consuming this backend.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash-persistent` and `@game-agent/tool-pwsh-persistent`: strips raw ANSI control sequences via `TerminalSanitizer`, replies to terminal capability probes via `@xterm/headless`, and bounds retained scrollback (`scrollbackLines`, `scrollbackMaxBytes`, `maxReadBytes`).

#### KV Cache effect

None directly; `@game-agent/terminal-bash` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/config.ts`](src/config.ts):

- Rejects `sandbox/mode` transitions on a session while that owner has any active or pending PTY session (`ensureSandboxModeFence`); callers must close open terminals before switching sandbox mode.
- Confined modes (`read-only`, `workspace-write`) fail with `TerminalError` (`NO_SANDBOX`) if no `ctx.sandbox` provider is mounted, and `spawnTerminal()` requires `node-pty` + `@xterm/headless` to be loadable at runtime.
- `TerminalSanitizer` normalizes output for line-oriented text consumption rather than full-screen TUI framebuffers.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
