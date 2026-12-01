---
description: "Abstract ctx.subprocess SubprocessRuntime Service Definition, scrubbedParentEnv, managed process/terminal contracts, and ./control channel."
kind: "package-reference"
---

# @game-agent/subprocess

English | [中文](README.zh.md)

## Summary

`@game-agent/subprocess` defines the abstract `SubprocessRuntime` kernel service (`ctx.subprocess`), providing one contract for executable lookup (`resolveExecutable`), managed process spawning (`spawn`), terminal allocation (`spawnTerminal`, `terminalEnvironment`), and credential-scrubbed child environments (`scrubbedParentEnv`). Callers supply explicit `SubprocessSpawnSpec` stdio dispositions (`pipe`, `inherit`, or bounded `SubprocessCollect` with optional spill files) and control deadlines through `AbortSignal`. It also exports `SubprocessError` codes, `subprocessSpawnFailure()`, and the `@game-agent/subprocess/control` FD-3 duplex channel helper. Mount `@game-agent/subprocess-local` at runtime.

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

Depend on `@game-agent/subprocess` when spawning managed child processes, allocating terminals, scrubbing child environments, or implementing a `SubprocessRuntime` provider.

### When to choose it

Use `@game-agent/subprocess` whenever a package spawns host commands, MCP stdio transports, ripgrep (`@game-agent/tool-fs-search`), shell executors, or PTY backends (`@game-agent/terminal-bash`). Mount `@game-agent/subprocess-local` in profiles to supply `ctx.subprocess`.

### Minimal configuration

`@game-agent/subprocess` exports an abstract `Service` subclass (`super(ctx, 'subprocess')`) with no plugin `Config`. Direct spawners outside `ctx.subprocess` can also import `scrubbedParentEnv()`:

```ts
import { scrubbedParentEnv, type SubprocessSpawnSpec } from '@game-agent/subprocess'
import { openInheritedControlChannel } from '@game-agent/subprocess/control'

const env = scrubbedParentEnv()
const control = openInheritedControlChannel()
```

See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), [`src/error.ts`](src/error.ts), and [`src/control.ts`](src/control.ts) for full contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Explicit-spec seam with zero defaults**: `SubprocessSpawnSpec` and `SubprocessTerminalSpawnSpec` require callers to specify `cwd`, `stdio` dispositions, `graceMs`, and caps explicitly so policy stays in consumer config (`bash-local`, `tool-fs-search`, `terminal-bash`) rather than hidden service defaults.
- **Credential and `GAME_AGENT_*` scrubbing**: `scrubbedParentEnv()` strips variables matching `SENSITIVE_ENV_PATTERN` (`/KEY|PASSWORD|SECRET|TOKEN/i`) and case-insensitive `GAME_AGENT_*` prefixes while re-applying `@game-agent/http-proxy` child proxy routing via `proxyEnvironmentForChild()`.
- **Non-consuming readers and managed ranges**: `SubprocessCollectedOutputs` exposes offset-based `SubprocessOutputReader` (`readFrom(fromByte)`) so multiple observers never steal bytes, while `terminate()` and `waitForExit()` operate on the provider's entire managed process range.
- **Inherited `./control` protocol**: [`src/control.ts`](src/control.ts) reserves `SUBPROCESS_CONTROL_FD = 3` and `SUBPROCESS_CONTROL_ENV = 'GAME_AGENT_SUBPROCESS_CONTROL_FD'` for private runner bootstrap handshakes.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SubprocessRuntime` abstract service, `Context.subprocess` augmentation, `SENSITIVE_ENV_PATTERN`, and `scrubbedParentEnv()` |
| [`src/types.ts`](src/types.ts) | `SubprocessSpawnSpec`, `SubprocessHandle`, `SubprocessTerminalHandle`, `SubprocessCollect`, and `CollectedOutput` |
| [`src/error.ts`](src/error.ts) | `SUBPROCESS_ERROR_CODES` (7 codes), `SubprocessError`, `SubprocessExecutableNotFoundError`, and `subprocessSpawnFailure()` |
| [`src/control.ts`](src/control.ts) | `@game-agent/subprocess/control` FD-3 duplex channel opener for spawned child processes |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Subprocess Group Overview](../README.md) — compares the seam, local provider, and Win32 library.
- [`@game-agent/subprocess-local`](../subprocess-local/README.md) — concrete host-OS implementation of `SubprocessRuntime`.
- [`@game-agent/shell`](../../shell/shell/README.md) — higher-level `ctx.shell` seam built over `ctx.subprocess`.
- [`@game-agent/http-proxy`](../../util/http-proxy/src/index.ts) — supplies `proxyEnvironmentForChild()` used by `scrubbedParentEnv()`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash`, `@game-agent/tool-pwsh`, `@game-agent/tool-fs-search`, and `@game-agent/terminal-bash`: `scrubbedParentEnv()` prevents runtime API secrets from leaking into model-driven commands, while `CollectedOutput` and `SubprocessError` shape bounded tool outputs and spawn failures.

#### KV Cache effect

None directly; `@game-agent/subprocess` registers no system prompts or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts):

- Provides only the abstract `SubprocessRuntime` class; a concrete provider such as `@game-agent/subprocess-local` must be mounted for `ctx.subprocess` to exist at runtime.
- `SENSITIVE_ENV_PATTERN` (`/KEY|PASSWORD|SECRET|TOKEN/i`) uses heuristic name matching and strips matching ambient variables unless explicitly forwarded through `spec.env`.
- Applies no default timeouts, working directories, or output caps; callers must pass fully specified `SubprocessSpawnSpec` and `SubprocessTerminalSpawnSpec` values.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
