---
description: "SandboxBashExecutor provider confining bash -c via ctx.sandbox and ctx.sandboxPolicy while classifying denials and runner failures."
kind: "package-reference"
---

# @game-agent/bash-sandbox

English | [中文](README.zh.md)

## Summary

`@game-agent/bash-sandbox` implements `ctx.shell` (`SandboxBashExecutor`) by subclassing `@game-agent/bash-local` to confine `bash -c` commands through `ctx.sandbox` under per-call policies from `ctx.sandboxPolicy`. For `read-only` and `workspace-write`, it wraps `['bash', '-c', command]` with `ctx.sandbox.confine()`, retains per-process runner signatures until settlement, and classifies sandbox denials (`sandbox.denied`) separately from broken runner failures (`SandboxUnavailableError` in foreground, `runnerFailed` in background). Under `danger-full-access`, commands run unwrapped.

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

Mount `@game-agent/bash-sandbox` in place of `@game-agent/bash-local` alongside `@game-agent/sandbox` and `@game-agent/sandbox-policy`.

### When to choose it

Choose `@game-agent/bash-sandbox` on Linux and macOS profiles (as `@game-agent/base` mounts when `process.platform !== 'win32'`) whenever `bash` commands must run under OS confinement. On Windows (`win32`), mount `@game-agent/pwsh-sandbox` instead.

### Minimal configuration

`SandboxBashExecutor` inherits `@game-agent/bash-local`'s `Config` verbatim; sandbox defaults live on `ctx.sandboxPolicy`:

```yaml
- id: bash-sandbox
  name: '@game-agent/bash-sandbox'
  config:
    timeoutMs: 120000
    maxTimeoutMs: 600000
```

See [`@game-agent/bash-local`](../bash-local/README.md) for all six volatile `Config` fields, and [`src/index.ts`](src/index.ts) for `SandboxBashExecutor`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Per-call confinement and policy fallback**: `resolve()` stamps `request.sandboxPolicy ?? this.ctx.sandboxPolicy.resolve()`. When `mode !== 'danger-full-access'`, `execute()` passes an async prepare callback to `executeArgv()` that calls `ctx.sandbox.confine(['bash', '-c', spec.command], policy, signal)` within the execution's own deadline.
- **Per-process signature attribution**: `processFacts` stores each live process's `denialSignatures`, `runnerFailureRules`, `enforcement`, and `runnerProgram` until settlement so concurrent executions with different runners never cross-contaminate diagnostics.
- **Runner failure vs denial ranking**: On settlement, [`src/helpers.ts`](src/helpers.ts) checks `classifyRunnerFailure()` and `isRunnerSpawnFailure()` before `matchesSignature()` so a broken sandbox runner throws `SandboxUnavailableError` (foreground) or marks `runnerFailed: true` (background) instead of misreporting a normal denial.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SandboxBashExecutor` (`inject = ['subprocess', 'sandbox', 'sandboxPolicy']`) and `onProcessDone()` |
| [`src/helpers.ts`](src/helpers.ts) | `classifyDenial()`, `classifyRunnerFailure()`, `isRunnerSpawnFailure()`, and `matchesSignature()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares `bash-sandbox` with `bash-local` and `pwsh-sandbox`.
- [`@game-agent/bash-local`](../bash-local/README.md) — base class providing `Config`, `ENV_OVERRIDES`, and `executeArgv()`.
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.md) — `ctx.sandbox` `confine()` contract and failure classifiers.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — resolves `SandboxExecutionPolicy` and `defaultMode`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash`: exposing `sandboxMode` causes `tool-bash` to advertise `sandbox_permissions` and `justification`, while `result.sandbox` drives `[sandbox: ...]` denial markers and runner-failure warnings.

#### KV Cache effect

None directly; `@game-agent/bash-sandbox` registers no system prompts, though exposing `sandboxMode` enables static escalation fields on `tool-bash`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Requires both `ctx.sandbox` and `ctx.sandboxPolicy` to be mounted; missing or broken OS runners fail closed with `SandboxUnavailableError` (`SANDBOX_UNAVAILABLE`) or `runnerFailed: true` rather than falling back to unconfined execution.
- Only POSIX `bash -c` invocations are supported; Windows profiles disable `bash-sandbox` in favor of `@game-agent/pwsh-sandbox`.
- Confines commands per invocation only; persistent PTY shells are handled separately by `@game-agent/terminal-bash`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
