---
description: "Model-facing owner-scoped persistent pwsh tool backed by ctx.terminals PTY sessions preserving working directory and environment across calls."
kind: "package-reference"
---

# @game-agent/tool-pwsh-persistent

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-pwsh-persistent` registers an owner-scoped persistent `pwsh` tool over `ctx.terminals`, `ctx.tools`, and `ctx.workingDirectory`, serving as the PowerShell counterpart of `@game-agent/tool-bash-persistent`. Each `Agent` owner receives an isolated interactive PTY PowerShell session whose location and environment variables persist across calls. Commands queue per owner, wrap via single-line backtick-escaped `Invoke-Expression` with nonce markers to extract `$LASTEXITCODE` / `$?`, and clip at `maxOutputChars`. Timeouts, aborts, or shell exits reset the session.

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

Mount `@game-agent/tool-pwsh-persistent` instead of `@game-agent/tool-pwsh` alongside `@game-agent/terminal` and `@game-agent/terminal-bash` (configured with `shellDialect: 'pwsh'`).

### When to choose it

Choose `@game-agent/tool-pwsh-persistent` when Windows or PowerShell agents require stateful `Set-Location` / `$env:` persistence across `pwsh` calls. Choose `@game-agent/tool-pwsh` for fresh-process `workdir`, `ctx.jobs` background promotion, `ctx.shellEnv`, or per-call sandbox escalation.

### Minimal configuration

All `Config` fields are optional; `backendType` defaults to `'shell'`:

```yaml
- id: tool-pwsh-persistent
  name: '@game-agent/tool-pwsh-persistent'
  config:
    backendType: shell
    timeoutMs: 300000
    maxOutputChars: 16000
```

| Field | Type | Default | Description |
|---|---|---|---|
| `backendType` | `string` | `'shell'` | Registered `ctx.terminals` backend type (must back a `pwsh` PTY dialect). |
| `timeoutMs` | `number` | `300000` | Wall-clock per-command timeout in milliseconds before resetting the owner's PTY shell. |
| `maxOutputChars` | `number` | `16000` | Maximum returned output characters before clipping with `<response clipped>`. |
| `description` | `string` | `DEFAULT_DESCRIPTION` | Non-empty model-facing tool description. |

See [`src/index.ts`](src/index.ts) for `Config`, `quoteForPwsh()`, and session reset semantics.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **PowerShell twin of `tool-bash-persistent`**: Shares the lazy `WeakMap`/`Map` per-`Agent` PTY lifecycle, `25` ms polling loop, `stdin_read` early return, and `owner.onDispose()` / fiber disposal cleanup.
- **Single-line `Invoke-Expression` framing**: `quoteForPwsh()` escapes backticks, quotes, `$`, newlines (`` `n ``), and `ESC` (`` `e ``) so multi-line PowerShell scripts execute on one physical line without PSReadLine wrapping, emits UUID `start`/`end` markers via `Write-Output`, captures `$LASTEXITCODE` or `$?`, and strips the echoed wrapper string from captured output. Non-zero exits append `[exit code: N]`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`), `quoteForPwsh()`, `wrapCommand()`, and `pwsh` tool |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `tool-pwsh-persistent` with `tool-pwsh` and `tool-bash-persistent`.
- [`@game-agent/terminal`](../../terminal/terminal/README.md) — owner-scoped `ctx.terminals` PTY service consumed here.
- [`@game-agent/terminal-bash`](../../terminal/terminal-bash/README.md) — PTY backend supporting `shellDialect: 'pwsh'`.
- [`@game-agent/tool-pwsh`](../tool-pwsh/README.md) — fresh-process alternative supporting `ctx.jobs`, `ctx.shellEnv`, and Windows sandbox escalation.

-----

<a id="model-experience"></a>
## Model Experience

### `pwsh` (persistent)

#### What the model sees

The model sees a single-parameter `pwsh` tool (`command` only, no `workdir`, `timeoutMs`, `run_in_background`, or `sandbox_permissions`), with no extra `ctx.systemPrompt` section added. Non-zero exits append `[exit code: N]` while clean exit `0` omits any exit marker; timeouts and exits append reset guidance.

#### Token effect

`maxOutputChars` (default `16000`) clips oversized output with `<response clipped>` (referencing `Select-String`) and warns if terminal scrollback dropped earlier lines.

#### KV Cache effect

Tool name, description (`Config.description`), and single-parameter schema remain completely static for the plugin's lifetime, preserving prompt prefix caching.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts):

- Requires an owning `exec.agent` session (`ToolContextUnavailableError` is thrown for agentless calls) and shares the `'pwsh'` tool name with `@game-agent/tool-pwsh` (mutually exclusive in one `ctx.tools` registry).
- Requires the configured `ctx.terminals` `backendType` (e.g. `@game-agent/terminal-bash`) to run `shellDialect: 'pwsh'`; pointing at a POSIX `bash` backend fails command syntax.
- Exposes no `workdir`, `run_in_background`, `timeoutMs` parameter, `ctx.shellEnv` per-call refresh, or `sandbox_permissions` escalation arguments, and resets the session on timeout or abort.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
