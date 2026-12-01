---
description: "Shared filesystem path resolution for $GAME_AGENT_HOME and $GAME_AGENT_AGENTS_HOME, XDG home categories, symbolic display labels, and canonicalizeWatchPath."
kind: "package-library"
---

# @game-agent/home-paths

English | [中文](README.zh.md)

## Summary

`@game-agent/home-paths` resolves and labels **game-agent** user-data directories (`$GAME_AGENT_HOME` / `~/.game-agent`) and shared agent configuration roots (`$GAME_AGENT_AGENTS_HOME` / `~/.agents`). It expands tilde prefixes (`~`, `~/`, `~\`), treats empty or whitespace-only environment overrides as unset, joins XDG-style category directories (`config`, `data`, `state`, `cache`, `backup`) via `gameAgentPath`, and formats symbolic display labels (`gameAgentHomeDisplay`, `agentsHomeDisplay`) that never leak machine paths. It also provides `canonicalizeWatchPath` to resolve symlinks and Windows short-name aliases before starting file watchers.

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

Use `@game-agent/home-paths` (consumed by `@game-agent/app-boot`, `@game-agent/attachment-local`, `@game-agent/credentials-local`, `@game-agent/llm-messages`, `@game-agent/shell-env`, `@game-agent/skill-filesystem`, and `@game-agent/cli`) whenever locating persistent user directories, cache paths, or watcher roots. It is a plain path utility library with no kernel plugin interface.

### Entry point

Resolve category paths with `gameAgentPath`, top-level home paths with `gameAgentHomePath`, or canonical watcher targets with `canonicalizeWatchPath`. See [`src/index.ts`](src/index.ts) for every exported constant and helper.

```ts
import { canonicalizeWatchPath, gameAgentHomeDisplay, gameAgentPath, resolveGameAgentHome } from '@game-agent/home-paths'

const home = resolveGameAgentHome()
const label = gameAgentHomeDisplay(home) // '~/.game-agent' or '$GAME_AGENT_HOME'
const cacheDir = gameAgentPath('cache', 'models')
const watchTarget = await canonicalizeWatchPath(cacheDir)
```

`resolveGameAgentHome` and `resolveAgentsHome` prioritize an explicit override first, then a non-blank environment variable (`GAME_AGENT_HOME` / `GAME_AGENT_AGENTS_HOME`), and finally the OS home directory. `canonicalizeWatchPath` throws if ancestor traversal fails with a non-`ENOENT` error or if the deepest existing ancestor of a missing suffix is not an enumerable directory.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains root precedence, symbolic display, and watcher canonicalization; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`resolveRoot` ignores blank environment strings so an empty override never falls back to `resolve('')` (the current working directory) and expands `~`, `~/`, and `~\` against `os.homedir()`. `gameAgentPath` organizes new files into five XDG-inspired categories (`config`, `data`, `state`, `cache`, `backup`) without creating directories on disk. `canonicalizeWatchPath` walks upward from `path.resolve(path)` until `realpath` succeeds; when trailing segments do not yet exist, it opens the resolved ancestor with `opendir` (and closes it) to verify it is an enumerable directory across Windows and POSIX before re-appending the missing segments.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Root resolvers, `gameAgentPath`, `gameAgentCachePath`, symbolic display helpers, and `canonicalizeWatchPath` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/util-workspace-path`](../workspace-path/README.md) — browser-safe workspace path and `game-agent-resource://file/…` URI helpers.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/home-paths` computes host user-data paths with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/home-paths` generates no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect stateless path calculation and Node.js host dependency:

- **Node.js-only**: Imports `node:fs/promises`, `node:os`, and `node:path`; browser code must use `@game-agent/util-workspace-path` instead.
- **No directory creation**: `gameAgentHomePath`, `gameAgentPath`, and `gameAgentCachePath` compute normalized absolute paths without calling `mkdir`.
- **Single-token tilde expansion**: `expandHomePath` expands only `~`, `~/`, and `~\` for the current OS user; `~user/` syntax is returned unchanged.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
