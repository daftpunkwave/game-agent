---
description: "Agent skill provider registry (ctx.skills) merging scoped SkillProvider catalogs and runtime skills by rank, caching observations, and rendering <skill_content> blocks."
kind: "package-reference"
---

# @game-agent/skill

English | [中文](README.zh.md)

## Summary

`@game-agent/skill` mounts `SkillRegistry` (`ctx.skills`), the Service Definition of the skill seam. Concrete providers (`registerProvider`) and runtime skills (`register`) file into global or agent-scoped layers (`@game-agent/scope`), where closer scope layers shadow outer ones and same-layer duplicates resolve by ascending numeric `rank` (`RUNTIME_RANK = 250`, `BUNDLED_SKILL_RANK = 600`). Consumers read sorted summaries via `list`/`snapshot`, fetch bodies on demand via `get`, format payloads with `renderSkillContent`, and listen to `'skills/change'`. Without a mounted provider or runtime skill, the catalog stays empty.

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

Mount `SkillRegistry` alongside at least one provider such as `@game-agent/skill-filesystem` (or register runtime skills via `ctx.skills.register(...)`), then read summaries or load definitions from consumers like `@game-agent/tool-skill`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/skill` whenever you register custom `SkillProvider` implementations, contribute runtime skills programmatically, or consume `ctx.skills` catalogs. For local Markdown skill discovery and file watching, also mount [`@game-agent/skill-filesystem`](../skill-filesystem/README.md).

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml` (or `ctx.plugin(SkillRegistry)`); configuration is defined in [`src/index.ts`](src/index.ts):

```yaml
- id: skill
  name: '@game-agent/skill'
  config:
    collectCacheMaxEntries: 128
```

| Field | Type | Default | Constraint / Notes |
|---|---|---|---|
| `collectCacheMaxEntries` | `number` | `128` | Integer `>= 1`; maximum completed `(cwd, scopeChain, revision)` catalog entries cached in memory |

Key exported contracts:

- `SkillRegistry` (`ctx.skills`): `registerProvider(create)`, `register(skill)`, `list(options?)`, `snapshot(options?)`, and `get(name, options?)`.
- Validation & formatting: `isSkillName(name)`, `isModelInvocable(skill)`, `isUserInvocable(skill)`, `renderSkillContent(skill)`, `escapeText(value)`, and `BUNDLED_SKILL_RANK` (`600`).
- Errors & events: `SkillError` (`SKILL_NOT_FOUND`, `SKILL_NOT_MODEL_INVOCABLE`, `SKILL_INVALID_DEFINITION`, `SKILL_READ_FAILED`), kernel `'skills/change'` (`emit`), and `MessageSourceMap['skill-invocation']`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `SkillRegistry` stores provider registrations and runtime entries inside `ScopedLayers<SkillLayer>` keyed by `@game-agent/scope`. During `collectFresh`, it merges layers from global through the calling `scope`'s ancestor chain so the nearest layer wins duplicate names outright; within one layer, `compareIndexedCandidates` orders by `rank`, then monotonic `providerOrder`, then `localOrder`. Only complete observations (`complete: true` across all providers without a concurrent revision bump) enter `collectCache` (`collectCacheMaxEntries`). `get()` races `provider.get` against `options.signal` via `waitWithAbort`, validates loaded fields with `validateDefinition`, and invalidates stale entries if a provider returns a mismatched name.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SkillRegistry` (`ctx.skills`), `Config`, `renderSkillContent`, `skills/change` event, and layer resolution |
| [`src/error.ts`](src/error.ts) | `SKILL_ERROR_CODES`, `SkillErrorCode`, and `SkillError` |
| [`locale/en.json`](locale/en.json) | English service metadata |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese service metadata |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/skill-filesystem`](../skill-filesystem/README.md) — local disk `SkillProvider` implementation with Chokidar watching.
- [`@game-agent/tool-skill`](../tool-skill/README.md) — consumes `ctx.skills` to register the `skill` tool, `<available_skills>` catalog, and `/<name>` gestures.
- [`@game-agent/scope`](../../core/scope/README.md) — `ScopedLayers` and scope-chain resolution used to isolate per-agent/preset skills.
- [`@game-agent/error`](../../util/error/README.md) — `GameAgentError` base class extended by `SkillError`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through consumers such as `@game-agent/tool-skill` that read `ctx.skills` summaries and format loaded skill instructions using `renderSkillContent` (`<skill_content>`, `<skill_resources>`, and `<skill_instructions>`) and `SkillInvocationSource` (`kind: 'skill-invocation'`, `form: 'instructions'`).

#### KV Cache effect

`SkillRegistry` constructs no model requests itself; it caches discovered catalogs in memory and emits `'skills/change'` so consumers only append replacement catalog messages when resolved summaries or completeness change.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts) and [`src/error.ts`](src/error.ts):

- `SkillRegistry` ships no built-in discovery provider; mounting it without a provider plugin or `register()` calls always returns an empty catalog.
- Skill names must obey lowercase kebab-case (`^[a-z0-9]+(?:-[a-z0-9]+)*$`); invalid runtime registrations throw `SKILL_INVALID_DEFINITION`, and invalid names return `undefined` from `get()`.
- Registering a provider named `'runtime'` throws (`"runtime"` is reserved), and duplicate runtime skill names within the same scope layer log a warning and return a no-op disposer while preserving the first registration.
- When any provider throws during `list()` or returns `complete: false`, `SkillCatalogSnapshot.complete` is `false` and the result is never inserted into `collectCache`, causing subsequent lookups to re-run discovery.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
