---
description: "The deliverables package group: model guidance for file links, the present tool that records deliverable files in the session log, and per-turn workspace change records under packages/deliverables/."
kind: "package-group"
---

# deliverables/ — Files a Turn Delivers or Changes

English | [中文](README.zh.md)

## Summary

The `deliverables` package group lets a host show the user which files an agent produced or changed. `@game-agent/deliverable-file-references` adds system prompt guidance on linking existing files and when to call `present`, `@game-agent/tool-present` registers the `present` tool that records chosen files as `deliverables/presented` session events, and `@game-agent/workspace-changes` records each turn's file changes from git snapshots and whole-file captures. None of these packages renders files; clients read the recorded events and comparisons.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The three plugins split model guidance, explicit delivery declarations, and automatic change recording.

| Package | Plugin | Role |
|---|---|---|
| [`deliverable-file-references/`](deliverable-file-references/README.md) | `deliverable-file-references` | System prompt section on linking existing files and calling `present` |
| [`tool-present/`](tool-present/README.md) | `tool-present` | Model-facing `present` tool that records files as `deliverables/presented` events |
| [`workspace-changes/`](workspace-changes/README.md) | `workspace-changes` | Per-turn workspace file changes with per-file comparisons |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/tools`](../core/tools/README.md) — tool registry and execution pipeline that `present` runs through.
- [`@game-agent/system-prompt`](../core/system-prompt/README.md) — section registry that carries the file-reference guidance.
- [`@game-agent/working-directory`](../session/working-directory/README.md) — session working directory that resolves relative paths.

<a id="dev-note"></a>
## Dev Note

None.
