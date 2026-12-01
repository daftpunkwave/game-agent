---
description: "ctx.shellEnv ShellEnvRegistry plugin managing trusted per-execution GAME_AGENT_* variables with reserved built-ins and contributor registration."
kind: "package-reference"
---

# @game-agent/shell-env

English | [中文](README.zh.md)

## Summary

`@game-agent/shell-env` provides `ctx.shellEnv` (`ShellEnvRegistry`), a tool-independent registry of trusted `GAME_AGENT_*` environment variables rebuilt before each model shell invocation. On `collect(execution)`, it emits built-in facts (`GAME_AGENT_HOME`, `GAME_AGENT_SHELL='1'`, optional `GAME_AGENT_NODE_EXECUTABLE`, `GAME_AGENT_SESSION_ID`, and profile paths from `ctx.profileContext`) plus sorted plugin contributions. Registered contributors declare owned `GAME_AGENT_*` keys up front and dispose automatically with their plugin fiber. Executors strip ambient `GAME_AGENT_*` variables and merge this snapshot last.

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

Mount `@game-agent/shell-env` in compositions running `@game-agent/tool-bash` or `@game-agent/tool-pwsh`, or inject `shellEnv` to register plugin-owned `GAME_AGENT_*` variables.

### When to choose it

Mount `@game-agent/shell-env` whenever model-facing shell tools run (`@game-agent/base` includes it by default); both `tool-bash` and `tool-pwsh` require `ctx.shellEnv` in `inject`.

### Minimal configuration

`Config` accepts one optional field overriding `GAME_AGENT_HOME`:

```yaml
- id: shell-env
  name: '@game-agent/shell-env'
  config:
    gameAgentHome: !!js process.env.GAME_AGENT_HOME
```

| Field | Type | Default | Description |
|---|---|---|---|
| `gameAgentHome` | `string` | `resolveGameAgentHome()` (`$GAME_AGENT_HOME` or `~/.game-agent`) | Directory exposed as `GAME_AGENT_HOME` in every collected snapshot. |

See [`src/index.ts`](src/index.ts) and [`src/error.ts`](src/error.ts) for `ShellEnvRegistry`, `BashEnvContributor`, and `SHELL_ENV_CONTRIBUTION_INVALID`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Reserved built-in facts**: `collect(execution)` populates `GAME_AGENT_HOME`, `GAME_AGENT_SHELL='1'`, `GAME_AGENT_NODE_EXECUTABLE` (unless running inside a `node:sea` single-executable binary), `GAME_AGENT_SESSION_ID` (from `execution.agent.session.header.id`), and `GAME_AGENT_PROFILE` / `GAME_AGENT_PROFILE_DIR` / `GAME_AGENT_INSTALL_DIR` (when `ctx.profileContext` is mounted).
- **Declared ownership and fiber-scoped cleanup**: `register(contributor)` validates unique contributor names, `GAME_AGENT_[A-Z][A-Z0-9_]*` key syntax, non-empty variable descriptions, and non-overlap against `RESERVED_BASH_ENV_KEYS` and existing owners, unregistering automatically via `ctx.effect`.
- **Deterministic snapshot validation**: `collect()` invokes contributors in sorted name order, rejects undeclared keys or non-string values with `ShellEnvError` (`SHELL_ENV_CONTRIBUTION_INVALID`), and freezes the sorted result object.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ShellEnvRegistry`, `Config`, `apply()`, built-in variable collection, and `register()`/`list()` |
| [`src/error.ts`](src/error.ts) | `SHELL_ENV_ERROR_CODES` (`SHELL_ENV_CONTRIBUTION_INVALID`) and `ShellEnvError` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Shell Group Overview](../README.md) — places `shell-env` alongside `ctx.shell` executors and tools.
- [`@game-agent/tool-bash`](../tool-bash/README.md) and [`@game-agent/tool-pwsh`](../tool-pwsh/README.md) — consume `ctx.shellEnv.collect(exec)` on every command.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — defines `GAME_AGENT_ENV_PREFIX` and scrubs ambient `GAME_AGENT_*` entries before merging `gameAgentEnv`.
- [`@game-agent/home-paths`](../../util/home-paths/src/index.ts) — resolves default `$GAME_AGENT_HOME` paths.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-bash` and `@game-agent/tool-pwsh`, whose tool descriptions inform the model that managed `$GAME_AGENT_*` (or `$env:GAME_AGENT_*`) environment variables expose current rig facts inside commands.

#### KV Cache effect

None directly; `ctx.shellEnv` injects values into subprocess `env` at execution time rather than modifying prompt prefixes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- `list()` enumerates only plugin-registered contributors and omits the 7 registry-owned built-in `GAME_AGENT_*` variables (`GAME_AGENT_HOME`, `GAME_AGENT_SHELL`, `GAME_AGENT_SESSION_ID`, `GAME_AGENT_PROFILE`, `GAME_AGENT_PROFILE_DIR`, `GAME_AGENT_INSTALL_DIR`, `GAME_AGENT_NODE_EXECUTABLE`).
- Persistent PTY tools (`@game-agent/tool-bash-persistent`, `@game-agent/tool-pwsh-persistent`) do not inject `ctx.shellEnv` per command because they reuse a long-lived `ctx.terminals` session.
- Inside a `node:sea` single-executable application, `GAME_AGENT_NODE_EXECUTABLE` is omitted from `collect()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
