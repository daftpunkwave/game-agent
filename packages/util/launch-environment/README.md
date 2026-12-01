---
description: "Immutable layered launch-time environment snapshot tracking process, project-env, and user-env provenance plus SSH launch detection."
kind: "package-library"
---

# @game-agent/launch-environment

English | [中文](README.zh.md)

## Summary

`@game-agent/launch-environment` captures an immutable `LaunchEnvironmentSnapshot` at boot so runtime consumers read consistent launch variables and know which trust layer supplied each value (`process`, `project-env`, or `user-env`). `createLaunchEnvironmentSnapshot` freezes layer copies in canonical trust order, while `launchEnvironmentOf(ctx)` reads the snapshot from `ctx.launchEnvironment` or falls back to `process.env`. `launchedThroughSsh` checks only the `process` layer for `SSH_CONNECTION` or `SSH_TTY` so `.env` files cannot spoof an SSH session.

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

### When to use it

Use `@game-agent/launch-environment` (consumed by `@game-agent/app-boot`, `@game-agent/credentials`, `@game-agent/credentials-local`, `@game-agent/llm-messages`, `@game-agent/messages-auth`, and `@game-agent/cli`) instead of reading `process.env` directly after `chdir` or workspace changes, or whenever a consumer must restrict lookups to trusted layers via `getFrom`. It is a plain library with no kernel plugin interface.

### Entry point

Build a snapshot with `createLaunchEnvironmentSnapshot(layers)` in launchers, or read the active snapshot from `Context` via `launchEnvironmentOf(ctx)`. See [`src/index.ts`](src/index.ts) for all exported interfaces and `Context` module augmentation.

```ts
import { createLaunchEnvironmentSnapshot, launchedThroughSsh } from '@game-agent/launch-environment'

const snapshot = createLaunchEnvironmentSnapshot([
  { source: 'user-env', path: '/home/user/.game-agent/.env', values: { API_KEY: 'user' } },
  { source: 'process', values: { SSH_TTY: '/dev/pts/0' } },
])
const key = snapshot.get('API_KEY') // { value: 'user', source: 'user-env', path: ... }
const isSsh = launchedThroughSsh(snapshot) // true
```

`get(name)` searches `process`, `project-env`, then `user-env`, returning `undefined` when absent; empty string values are preserved for callers to judge.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains layer ordering, case folding, and `Context` fallback; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`createLaunchEnvironmentSnapshot` copies each supplied layer into an internal `Map` and normalizes keys with `lookupKey` (`name.toUpperCase()` on `win32`, exact case elsewhere) so Windows case variants cannot split precedence. `SOURCE_ORDER` fixes lookup order as `['process', 'project-env', 'user-env']` regardless of input layer order, and `getFrom(name, sources)` restricts resolution to the caller's allowed sources. The package augments `@game-agent/kernel`'s `Context` interface with `launchEnvironment?: LaunchEnvironmentSnapshot` under slot `GAME_AGENT_LAUNCH_ENVIRONMENT_KEY` (`'launchEnvironment'`); `launchEnvironmentOf(ctx)` returns `ctx.get(GAME_AGENT_LAUNCH_ENVIRONMENT_KEY)` or wraps current `process.env` as a `'process'`-only snapshot.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `createLaunchEnvironmentSnapshot`, `launchEnvironmentOf`, `launchedThroughSsh`, `GAME_AGENT_LAUNCH_ENVIRONMENT_KEY`, and `Context` augmentation |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/http-proxy`](../http-proxy/README.md) — resolves proxy policy from a `LaunchEnvironmentSnapshot`.
- [`@game-agent/kernel`](../../kernel/README.md) — `Context` container augmented by `launchEnvironment`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/launch-environment` stores launch-time environment snapshots with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/launch-environment` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect snapshot immutability and deliberate separation from `.env` file parsing:

- **No `.env` file parsing**: Callers must read and parse `.env` files themselves before passing `LaunchEnvironmentLayerInput[]` to `createLaunchEnvironmentSnapshot`.
- **Snapshot does not track post-boot `process.env` mutations**: Once constructed, a snapshot never reflects later changes to `process.env`, though `launchEnvironmentOf(ctx)` reads live `process.env` when no launcher mounted `launchEnvironment`.
- **Empty strings count as set entries**: A layer supplying `""` satisfies `get()`/`getFrom()` and shadows lower-precedence layers, leaving blank-value semantics to each consumer.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
