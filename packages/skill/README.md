---
description: "The skill package group: layered skill registry seam (ctx.skills), local filesystem skill provider with watching, and the model-facing skill loader tool."
kind: "package-group"
---

# skill/ — Skill Discovery and Loading

English | [中文](README.zh.md)

## Summary

The `skill` group separates skill catalog resolution from filesystem discovery and model delivery. `@game-agent/skill` owns `ctx.skills` (`SkillRegistry`), merging scope-layered providers and runtime skills by rank while rendering canonical `<skill_content>` payloads. `@game-agent/skill-filesystem` implements `SkillProvider` over project, custom, user, and bundled skill roots with YAML frontmatter parsing and file watching. `@game-agent/tool-skill` exposes the model-facing `skill` tool, publishes digest-deduplicated `<available_skills>` catalogs on `agent/pre-step`, and expands explicit `/<name>` user skill gestures.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Mount `@game-agent/skill` with one or more providers such as `@game-agent/skill-filesystem`, and mount `@game-agent/tool-skill` when agents should discover and load skills:

| Package | Entry / `ctx` key | Role |
|---|---|---|
| [`skill/`](skill/README.md) | `ctx.skills` (`SkillRegistry`) | Scope-layered provider registry, rank precedence, catalog cache, `renderSkillContent`, and `SkillError` |
| [`skill-filesystem/`](skill-filesystem/README.md) | `skill-filesystem` (`FileSystemSkillProvider`) | Local Markdown skill discovery (`SKILL.md` bundles and flat `.md`), `ctx.fs` reads, and Chokidar watching |
| [`tool-skill/`](tool-skill/README.md) | `tool-skill` | Registers the `skill` tool, `<available_skills>` session catalog injection, and `/<name>` user gesture expansion |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — cross-package view of turn context, compaction, and interactive capabilities.
- [`@game-agent/tools`](../core/tools/README.md) — tool registration and scoped allow/deny rules controlling `skill` visibility.
- [`@game-agent/agent`](../core/agent/README.md) — `agent/pre-step` hook and agent scopes driving catalog and gesture injection.
- [`@game-agent/fs`](../fs/fs/README.md) — optional `ctx.fs` filesystem abstraction used by `skill-filesystem` when present.

<a id="dev-note"></a>
## Dev Note

None.
