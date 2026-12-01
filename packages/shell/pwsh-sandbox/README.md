---
description: "SandboxPwshExecutor provider confining pwsh invocations via ctx.sandbox and ctx.sandboxPolicy while classifying denials and runner failures."
kind: "package-reference"
---

# @game-agent/pwsh-sandbox

English | [中文](README.zh.md)

## Summary

`@game-agent/pwsh-sandbox` implements `ctx.shell` (`SandboxPwshExecutor`) by subclassing `@game-agent/pwsh-local` to confine PowerShell commands through `ctx.sandbox` under per-call policies from `ctx.sandboxPolicy`. On Windows (`win32`), `ctx.sandbox` resolves to the ACL `WRITE_RESTRICTED` runner chain (`@game-agent/sandbox-windows-acl`). Like `@game-agent/bash-sandbox`, it retains per-process runner signatures until settlement to separate genuine `sandbox.denied` errors from broken runners (`SandboxUnavailableError` in foreground, `runnerFailed` in background) and delegates `danger-full-access` unwrapped.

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

Mount `@game-agent/pwsh-sandbox` in place of `@game-agent/pwsh-local` alongside `@game-agent/sandbox` and `@game-agent/sandbox-policy`.

### When to choose it

Choose `@game-agent/pwsh-sandbox` on Windows (`win32`) profiles (as `@game-agent/base` mounts when `process.platform === 'win32'`) whenever PowerShell commands must run under OS write confinement. Off Windows, use `@game-agent/bash-sandbox`.

### Minimal configuration

`SandboxPwshExecutor` inherits `@game-agent/pwsh-local`'s `Config` verbatim; sandbox defaults live on `ctx.sandboxPolicy`:

```yaml
- id: pwsh-sandbox
  name: '@game-agent/pwsh-sandbox'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

See [`@game-agent/pwsh-local`](../pwsh-local/README.md) for all seven volatile `Config` fields (`cwd`, `timeoutMs`, `maxTimeoutMs`, `maxOutputBytes`, `maxSpillBytes`, `graceMs`, `pwshPath`), and [`src/index.ts`](src/index.ts) for `SandboxPwshExecutor`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **PowerShell twin of `bash-sandbox`**: `resolve()` stamps `request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()`. Under `read-only` or `workspace-write`, `execute()` passes an async prepare callback to `executeArgv()` that calls `ctx.sandbox.confine(this.argv(spec), policy, signal)` so the full `pwsh -NoLogo -NoProfile -NonInteractive -Command <ENCODING_PREAMBLE><command>` vector is confined.
- **Per-process signature attribution**: `processFacts` tracks each running process's `denialSignatures`, `runnerFailureRules`, `enforcement`, and `runnerProgram` until `onProcessDone()` or `result()` settles.
- **Runner failure vs denial classification**: [`src/helpers.ts`](src/helpers.ts) mirrors `@game-agent/bash-sandbox` so broken confinement runners raise `SandboxUnavailableError` in foreground or stamp `runnerFailed: true` in background instead of misreporting a policy denial.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxPwshExecutor` (`inject = ['subprocess', 'sandbox', 'sandboxPolicy']`) and `onProcessDone()` |
| [`src/helpers.ts`](src/helpers.ts) | `isRunnerSpawnFailure()`, `classifyDenial()`, `classifyRunnerFailure()`, and `matchesSignature()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `pwsh-sandbox` with `pwsh-local` and `bash-sandbox`.
- [`@game-agent/pwsh-local`](../pwsh-local/README.md) — base class providing `Config`, `ENCODING_PREAMBLE`, and `argv()`.
- [`@game-agent/sandbox-windows-acl`](../../sandbox/sandbox-windows-acl/README.md) — Windows ACL restricted-token runner backing `ctx.sandbox` on `win32`.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — resolves `SandboxExecutionPolicy` and `defaultMode`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-pwsh`: exposing `sandboxMode` causes `tool-pwsh` to advertise `sandbox_permissions` / `justification` plus Windows ConstrainedLanguage and named-pipe guidance, and `result.sandbox` drives `[sandbox: ...]` markers.

#### KV Cache effect

None directly; `@game-agent/pwsh-sandbox` registers no system prompts, though exposing `sandboxMode` enables static escalation parameters and sandbox notes on `tool-pwsh`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/helpers.ts`](src/helpers.ts):

- Requires both `ctx.sandbox` and `ctx.sandboxPolicy`; missing or failing runners fail closed with `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`) or `runnerFailed: true` instead of falling back to unconfined execution.
- On Windows (`win32`), `windows-acl` enforcement is `'partial'` (writes are confined while reads, network, and process visibility stay open; named pipes `stdio: 'pipe'` from child spawns fail with `EPERM`, and `read-only` triggers PowerShell `ConstrainedLanguage` mode).
- Confines per-invocation PowerShell processes only; persistent PTY sessions are handled by `@game-agent/terminal-bash`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
