---
description: "Local filesystem SkillProvider for ctx.skills discovering directory-bundle and flat Markdown skills across project, custom, user, and bundled roots with Chokidar watching."
kind: "package-reference"
---

# @game-agent/skill-filesystem

English | [中文](README.zh.md)

## Summary

`@game-agent/skill-filesystem` registers `FileSystemSkillProvider` on `ctx.skills` to discover `<dir>/SKILL.md` bundles and top-level `*.md` skills across project (`.game-agent/skills`, `.agents/skills`), custom (`customSkillDirs`), user (`$GAME_AGENT_HOME/skills`, `$GAME_AGENT_AGENTS_HOME/skills`), and bundled roots. It parses YAML frontmatter (`name`, `description`, `whenToUse`, `disable-model-invocation`, `user-invocable`), delegates non-bundled file reads to `ctx.fs` when available, watches active roots with Chokidar and missing-root ancestor polling, and invalidates catalogs on `fs/observed` edits. Discovery inspects direct root children only (`depth: 1`).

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

Mount `skill-filesystem` whenever `ctx.skills` should load local Markdown skills from workspaces, user homes, custom directories, or `$GAME_AGENT_BUNDLED_SKILL_DIR`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/skill-filesystem` as the standard host filesystem provider for `@game-agent/skill`. Mount multiple instances with distinct `providerName` values (and `includeDefaultRoots: false`) if you need isolated custom skill directories under separate provider names.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml` (all fields optional; defaults match [`src/index.ts`](src/index.ts)):

```yaml
- id: skill-filesystem
  name: '@game-agent/skill-filesystem'
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `providerName` | `string` | `'filesystem'` | Unique provider name (`minLength: 1`) |
| `includeDefaultRoots` | `boolean` | `true` | Includes project (`.game-agent/skills`, `.agents/skills`), user, and env bundled roots |
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` / `~/.game-agent` | User root base (`<gameAgentHome>/skills`, skips `.system`) |
| `agentsHome` | `string` | `$GAME_AGENT_AGENTS_HOME` / `~/.agents` | Shared user root base (`<agentsHome>/skills`) |
| `customSkillDirs` | `string[]` | `[]` | Extra directories scanned at rank `300` between project and user roots |
| `watch` | `boolean` | `true` | Enables Chokidar root watching and missing-root ancestor probes |
| `watchUsePolling` | `boolean` | `false` | Forces Chokidar polling mode instead of native OS watchers |
| `watchStabilityThresholdMs` | `number` | `200` | Positive integer `awaitWriteFinish` stability threshold |
| `watchPollIntervalMs` | `number` | `100` | Positive integer Chokidar and ancestor `watchFile` poll interval |
| `watchMaxProjects` | `number` | `128` | Positive integer cap on simultaneously watched project roots |
| `watchFollowSymlinks` | `boolean` | `true` | Whether Chokidar watches follow symbolic links |
| `bundledSkillDir` | `string` | `$GAME_AGENT_BUNDLED_SKILL_DIR` (if `includeDefaultRoots`) | Trusted host bundled skill root at `BUNDLED_SKILL_RANK` (`600`) |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `FileSystemSkillProvider` orders roots by fixed rank: `project-game-agent` (`100`) and `project-agents` (`200`) resolved from the nearest `.git` ancestor of `cwd`, `custom` (`300`), `user-game-agent` (`400`, skipping `.system`), `user-agents` (`500`), and `bundled` (`600`, `trustedHost: true`). For non-bundled roots, `ctx.get('fs')` routes directory listing and reads through `ctx.fs` when present; otherwise `node:fs/promises` is used. `parseFrontmatter` enforces kebab-case `name`, non-empty `description`, and canonical `disable-model-invocation` / `user-invocable` booleans (rejecting legacy camelCase keys). `SkillWatchManager` caps retained project watchers at `watchMaxProjects`, uses `fs.watchFile` on the nearest existing ancestor when a root directory does not yet exist, and invalidates synchronously when `fs/observed` fires for `'edit'` or `'write'`.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `apply`, `FileSystemSkillProvider`, frontmatter parser, and `SkillWatchManager` |
| [`locale/en.json`](locale/en.json) | English provider metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese provider metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/skill`](../skill/README.md) — `SkillRegistry` (`ctx.skills`), `SkillProvider` contract, and `SkillError`.
- [`@game-agent/tool-skill`](../tool-skill/README.md) — surfaces discovered filesystem skills to models and `/<name>` user invocations.
- [`@game-agent/fs`](../../fs/fs/README.md) — optional `ctx.fs` interface used for root resolution, file reads, and `fs/observed` invalidation.
- [`@game-agent/home-paths`](../../util/home-paths/README.md) — resolves `gameAgentHome`, `agentsHome`, and canonical watch paths.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `ctx.skills` and consumers such as `@game-agent/tool-skill` that expose discovered `SkillSummary` metadata and `SKILL.md` bodies (with `resourceBase.kind === 'directory'`) to the model.

#### KV Cache effect

File discovery and watchers only invalidate `ctx.skills` in-memory caches on disk changes or `fs/observed` events; KV Cache prefixes change only if a consumer updates the session's skill catalog message as a result.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- Discovery reads only direct subdirectories containing `SKILL.md` and direct top-level `*.md` files (`depth: 1`); nested subdirectories deeper than one level are not scanned.
- Skills without valid YAML frontmatter, kebab-case `name`, non-empty `description`, or canonical `disable-model-invocation` / `user-invocable` keys (legacy `disableModelInvocation`, `modelInvocable`, and `userInvocable` are rejected) are logged and skipped.
- Retaining more than `watchMaxProjects` (default `128`) distinct project roots evicts the oldest project watchers and triggers catalog invalidation.
- `user-game-agent` roots skip `.system` entries, and when `ctx.fs` is mounted, non-bundled skill reads are governed by the active `FileSystem` service's access rules.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
