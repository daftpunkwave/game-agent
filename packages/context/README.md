---
description: "The context package group: workspace instructions, @file path completion, cross-session snapshot references, and request clock injection."
kind: "package-group"
---

# context/ — Turn and Workspace Context Injectors

English | [中文](README.zh.md)

## Summary

The `context/` package group provides pluggable context contributors that enrich agent requests without mutating static system prompts unnecessarily. `@game-agent/agent-instructions` loads and reconciles `AGENTS.md` / `CLAUDE.md` files; `@game-agent/file-reference` and `@game-agent/file-reference-local` power path-only `@file` completion and usage guidance; `@game-agent/session-reference` resolves `game-agent-session:` mentions into byte-budgeted untrusted snapshots; and `@game-agent/time-context` appends throttled durable timestamps and browser time-zone guidance. Each injector enforces explicit byte, token, or rate bounds to protect context windows and prompt caches.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Five packages cover instruction discovery, file-reference completion, cross-session recall, and wall-clock context:

| Package | Kind / Key | Role |
|---|---|---|
| [`agent-instructions/`](agent-instructions/README.md) | `agent-instructions` | Loads baseline and file-touch-triggered `AGENTS.md` / `CLAUDE.md` instructions within per-chain UTF-8 byte caps |
| [`file-reference/`](file-reference/README.md) | `ctx.fileReferences` | Abstract `FileReferenceService` seam, `@file` token grammar, and `FILE_REFERENCE_PROMPT` |
| [`file-reference-local/`](file-reference-local/README.md) | `LocalFileReferenceService` (`ctx.fileReferences`) | Bounded workspace path index (`WorkspaceFileSearch`) and `context:file-reference` prompt section |
| [`session-reference/`](session-reference/README.md) | `ctx.sessionReferenceResolver` | Resolves `game-agent-session:` mentions into byte-bounded untrusted conversation snapshots and spill transcripts |
| [`time-context/`](time-context/README.md) | `time-context` | Appends throttled durable timestamps, browser time-zone guidance, and elapsed durations on eligible steps |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — maps context injectors alongside session storage, projections, and compaction.
- [`@game-agent/system-prompt`](../core/system-prompt/README.md) — host section and runtime context registry used by file-reference guidance.
- [`@game-agent/spill`](../spill/spill/README.md) — optional spill backend used by `@game-agent/session-reference` for truncated previews.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
