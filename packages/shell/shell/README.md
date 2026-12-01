---
description: "Abstract ctx.shell ShellExecutor Service Definition, execution/process contracts, and shared exit-status marker parser."
kind: "package-reference"
---

# @game-agent/shell

English | [中文](README.zh.md)

## Summary

`@game-agent/shell` defines the abstract `ShellExecutor` kernel service (`ctx.shell`), separating shell consumers from concrete OS executors. It specifies two-step request resolution (`resolve(request)` producing `ShellExecSpec`, followed by `execute(spec)` returning `ShellExecution`), incremental `readOutput()` and non-consuming `observed` stream readers, first-cause `timedOut` / `aborted` semantics, and `parseExitStatus()` for splitting `[exit code: N]` and `[killed by signal: X]` markers. Mount a concrete provider (`@game-agent/bash-local`, `@game-agent/bash-sandbox`, `@game-agent/pwsh-local`, or `@game-agent/pwsh-sandbox`) to supply `ctx.shell`.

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

Depend on `@game-agent/shell` when implementing a `ShellExecutor` provider, calling `ctx.shell` from tools or hooks, or parsing rendered exit markers in UI/host code.

### When to choose it

Use `@game-agent/shell` as the shared seam between shell executors (`bash-*`, `pwsh-*`), tools (`tool-bash`, `tool-pwsh`), and replay/presentation code importing `parseExitStatus()`. Profiles mount a concrete executor package rather than this abstract service alone.

### Minimal configuration

`@game-agent/shell` exports an abstract `Service` subclass (`super(ctx, 'shell')`) with no plugin `Config`. Concrete executors implement `resolve()` and `execute()`:

```ts
import type { Context } from '@game-agent/kernel'
import ShellExecutor, { type ShellExecRequest, type ShellExecSpec, type ShellExecution } from '@game-agent/shell'

export abstract class CustomShellExecutor extends ShellExecutor {
  constructor(ctx: Context) {
    super(ctx)
  }

  abstract resolve(request: ShellExecRequest): ShellExecSpec
  abstract execute(spec: ShellExecSpec): Promise<ShellExecution>
}
```

See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), and [`src/render.ts`](src/render.ts) for `ShellRunResult`, `ShellProcess`, `ShellSandboxInfo`, and `parseExitStatus()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Two-phase `resolve` → `execute`**: Callers pass a partial `ShellExecRequest` (`workdir`, `timeoutMs`, `onExpiry`, `stdoutMaxBytes`, `stdin`, `env`, `gameAgentEnv`, `sandboxPolicy`) to `resolve()`, which fills defaults and clamps caps into a `ShellExecSpec` before `execute()` spawns the process.
- **Dual foreground/background handle**: `execute()` returns `ShellExecution`, combining `ShellProcess` (`status`, `done`, incremental `readOutput()`, non-consuming `observed` readers, `kill()`, `sandbox`) with memoized foreground `result()`. `done` never rejects; spawn failures settle as `killed` with stderr notes while `result()` rejects only on infrastructure failure.
- **Shared exit-status marker parser**: [`src/render.ts`](src/render.ts) extracts trailing `\n[killed by signal: ...]` or `\n[exit code: N]` markers from rendered tool output so terminal UI cards display clean bodies and exit pills during replay.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ShellExecutor` abstract service, `Context.shell` augmentation, and `sandboxMode` getter |
| [`src/types.ts`](src/types.ts) | `ShellExecRequest`, `ShellExecSpec`, `ShellExecution`, `ShellProcess`, `ShellRunResult`, and `ShellSandboxInfo` |
| [`src/render.ts`](src/render.ts) | `parseExitStatus()` and `ParsedExitStatus` shared by shell tools and replay UI |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — compares all executors and tools in the `shell/` group.
- [`@game-agent/bash-local`](../bash-local/README.md) and [`@game-agent/bash-sandbox`](../bash-sandbox/README.md) — POSIX bash providers implementing `ShellExecutor`.
- [`@game-agent/pwsh-local`](../pwsh-local/README.md) and [`@game-agent/pwsh-sandbox`](../pwsh-sandbox/README.md) — PowerShell providers implementing `ShellExecutor`.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — underlying `CollectedOutput` and `SubprocessOutputReader` types re-exported here.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash` and `@game-agent/tool-pwsh`: `ShellRunResult`, `ShellSandboxInfo`, and `parseExitStatus()` define the exit-code, signal, timeout, and sandbox-denial facts rendered into tool output.

#### KV Cache effect

None directly; `@game-agent/shell` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- Provides only the abstract `ShellExecutor` class; a concrete provider such as `@game-agent/bash-sandbox` or `@game-agent/pwsh-sandbox` must be mounted for `ctx.shell` to exist at runtime.
- `sandboxMode` defaults to `undefined`, and `ShellExecutor` itself owns no session job IDs, polling, or completion notifications (those live in `@game-agent/jobs`).
- `parseExitStatus()` matches only trailing `\n[killed by signal: ...]` or `\n[exit code: N]` lines at string end, assuming clean exit `0` when neither marker is present.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
