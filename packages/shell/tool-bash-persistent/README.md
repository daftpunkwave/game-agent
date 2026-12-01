---
description: "Model-facing owner-scoped persistent bash tool backed by ctx.terminals PTY sessions preserving working directory and environment across calls."
kind: "package-reference"
---

# @game-agent/tool-bash-persistent

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-bash-persistent` registers an owner-scoped persistent `bash` tool over `ctx.terminals`, `ctx.tools`, and `ctx.workingDirectory`. Each `Agent` owner receives a dedicated interactive PTY shell session whose current directory and exported environment variables persist across consecutive tool calls. Commands are serialized per owner, wrapped on one physical line with nonce markers to extract `[Command finished with exit code N]`, and clipped at `maxOutputChars`. On timeout, abort, or shell exit, the session resets and warns the model that the next call starts fresh.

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

Mount `@game-agent/tool-bash-persistent` instead of `@game-agent/tool-bash` alongside `@game-agent/terminal` and `@game-agent/terminal-bash` when agents require stateful interactive bash sessions.

### When to choose it

Choose `@game-agent/tool-bash-persistent` for evaluation runners or benchmarks expecting `cd` and shell variables to persist across `bash` tool calls. Choose `@game-agent/tool-bash` when you want per-call `workdir`, `run_in_background`, `ctx.jobs` promotion, `ctx.shellEnv`, or per-call sandbox escalation.

### Minimal configuration

All `Config` fields are optional; `backendType` defaults to `'shell'`:

```yaml
- id: tool-bash-persistent
  name: '@game-agent/tool-bash-persistent'
  config:
    backendType: shell
    timeoutMs: 300000
    maxOutputChars: 16000
```

| Field | Type | Default | Description |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | Registered `ctx.terminals` backend type used to spawn per-owner PTY sessions. |
| `timeoutMs` | `number` | `300000` | Wall-clock per-command timeout in milliseconds before resetting the owner's PTY shell. |
| `maxOutputChars` | `number` | `16000` | Maximum returned output characters before clipping with `<response clipped>`. |
| `description` | `string` | `DEFAULT_DESCRIPTION` | Non-empty model-facing tool description. |

See [`src/index.ts`](src/index.ts) for `Config`, marker framing, and per-owner lifecycle cleanup.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Lazy per-owner PTY lifecycle**: `persistentShells()` maps each `Agent` to one `TerminalSessionId` via `ctx.terminals.spawn()`, registers an `owner.onDispose()` listener to kill the PTY when the agent ends, and cleans up all live shells on plugin fiber disposal.
- **Single-line nonce-framed execution**: `queues` serializes commands per `Agent`; `wrapCommand()` encodes the command with ANSI-C `$'...'` quoting on one physical line between UUID `start` and `end` markers (`eval -- ...`) so interactive bash never prints `PS2` prompts, then polls `ctx.terminals.startSend()` and `ctx.terminals.read()` every `25` ms until the end marker appears, the shell reads stdin (`stdin_read`), the shell exits, or `timeoutMs` fires.
- **Reset on timeout, abort, or exit**: Any command timeout (`PERSISTENT_BASH_TIMEOUT`), abort, or shell process exit kills and removes the owner's session and appends `SHELL_RESET_MESSAGE` so the model knows directory and environment state were reset.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), `persistentShells()`, `wrapCommand()`, and `bash` tool |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares persistent PTY tools with stateless `tool-bash`.
- [`@game-agent/terminal`](../../terminal/terminal/README.md) — owner-scoped `ctx.terminals` PTY service consumed here.
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.md) — default `'shell'` PTY backend supporting `bash` and `pwsh` dialects.
- [`@game-agent/tool-bash`](../tool-bash/README.md) — fresh-process alternative supporting `ctx.jobs`, `ctx.shellEnv`, and sandbox escalation.

-----

<a id="model-experience"></a>
## Model Experience

### `bash` (persistent)

#### What the model sees

The model sees a single-parameter `bash` tool (`command` only, no `workdir`, `timeoutMs`, `run_in_background`, or `sandbox_permissions`), with no extra `ctx.systemPrompt` section added. Results return command output followed by `[Command finished with exit code N]` (or timeout/exit/reset markers).

#### Token effect

`maxOutputChars` (default `16000`) clips oversized scrollback with `<response clipped>` and warns when terminal scrollback dropped earlier prefix lines.

#### KV Cache effect

Tool name, description (`Config.description`), and single-parameter schema remain completely static for the plugin's lifetime, preserving prompt prefix caching.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Requires an owning `exec.agent` session (`ToolContextUnavailableError` is thrown for agentless calls) and shares the `'bash'` tool name with `@game-agent/tool-bash` (mutually exclusive in one `ctx.tools` registry).
- Exposes no `workdir`, `run_in_background`, `timeoutMs` parameter, `ctx.shellEnv` per-call refresh, or `sandbox_permissions` escalation arguments.
- Any command timeout, abort, or `stdin_read` interruption either resets the shell (destroying `cd` / exported variables) or returns partial output immediately if a foreground command waits on interactive stdin.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
