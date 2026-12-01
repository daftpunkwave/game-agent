---
description: "Persist profile-level plugin configuration edits to game-agent.patch.yml with atomic file locking and Loader hot-reload reconciliation."
kind: "package-reference"
---

# @game-agent/config-editor

English | [中文](README.zh.md)

## Summary

`@game-agent/config-editor` provides the `ctx.configEditor` service (`ConfigEditor`) for safely inspecting and persisting plugin configuration overrides into an active profile's `game-agent.patch.yml`. It exposes current loader entries (`entries()`), separates inherited bundle defaults from user overrides (`configuration()`), and writes edits atomically under a file lock while triggering Loader reconciliation.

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

### When to choose it

Choose `@game-agent/config-editor` when a settings controller or host UI needs to persist user configuration edits back to `$GAME_AGENT_HOME/profiles/<name>/game-agent.patch.yml` and reconcile the running kernel tree without corrupting YAML formatting or losing inherited bundle layers.

### Minimal configuration

`@game-agent/config-editor` exports `ConfigEditor` (`ctx.configEditor`), injects `['loader', 'profileContext']`, and accepts no plugin `Config` fields (`config: {}`):

```ts
import ConfigEditor from '@game-agent/config-editor'

ctx.plugin(ConfigEditor)
const rows = ctx.configEditor.configuration()
```

See [`src/index.ts`](src/index.ts) for `entries()`, `configuration()`, and patch update methods.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`ConfigEditor` inspects entries owned by the root `include` fiber (requiring unique entry IDs within that scope) and composes underlying bundle layers through `@game-agent/app-boot` so callers see distinct `inherited` vs `override` snapshots. Updates acquire a lock via `@game-agent/atomic-write`, update the YAML CST via `yaml` preserving custom `!!js` tags (`tag:yaml.org,2002:js`), write atomically, and reconcile via `@game-agent/app-boot` / `@game-agent/hmr`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ConfigEditor` service (`ctx.configEditor`), inherited/override diffing, locked YAML persistence |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`boot/`](../README.md) — group overview of profile boot, CLI handoff, and reload services.
- [`@game-agent/app-boot`](../app-boot/README.md) — `loadProfileDirectory`, `composeEntries`, and `reconcileProfilePatches`.
- [`@game-agent/atomic-write`](../../util/atomic-write/README.md) — cross-process locking and atomic file writes.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/config-editor` reads and persists host profile YAML patches and does not inject model prompts or tools.

#### KV Cache effect

This package never modifies model messages or tool catalogs, so it has no KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Patch editing assumes root-level profile ownership and unique entry identifiers:

- Only entries attached under the root `include` fiber with unique IDs are editable; nested `$include` trees manage their own configuration independently.
- Requires `ctx.profileContext` (`game-agent --profile ...`), so standalone non-profile hosts disable or omit it.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
