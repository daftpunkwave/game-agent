---
description: "The spill package group: abstract spill storage seam, local filesystem backend, and token-budgeted tool-result retention policy."
kind: "package-group"
---

# spill/ — Spill Storage and Output Retention

English | [中文](README.zh.md)

## Summary

The `spill/` package group keeps oversized tool outputs and referenced conversation transcripts out of active prompt windows without losing full data. `@game-agent/spill` defines the abstract `ctx.spillStore` Service Definition (`SpillStore`), `@game-agent/spill-local` implements owner-only filesystem persistence and startup age cleanup, and `@game-agent/spill-policy` intercepts oversized tool outputs and PTC dispatch logs to replace them with head/tail previews plus retrieval locators. Retention stays best-effort: missing storage or pricing keeps inline output untouched.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Three packages separate the storage seam, the local backend, and the token-budget enforcement plugin:

| Package | Kind / Key | Role |
|---|---|---|
| [`spill/`](spill/README.md) | `ctx.spillStore` | Abstract `SpillStore` service contract and `SpillRef` / `SaveTextSpill` types |
| [`spill-local/`](spill-local/README.md) | `LocalSpillStore` (`ctx.spillStore`) | Private session-scoped filesystem store (`0700`/`0600`) with startup age sweep |
| [`spill-policy/`](spill-policy/README.md) | `spill-policy` | `tools/post-execute` and `tools/ptc-dispatch-log` token-budgeted retention plugin |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — maps spill storage alongside shell, filesystem, PTC, and background job packages.
- [`@game-agent/output-retention`](../util/output-retention/README.md) — shared omission notice formatting used by `@game-agent/spill-policy`.
- [`@game-agent/session-reference`](../context/session-reference/README.md) — consumes `ctx.spillStore` when saving oversized cross-session transcripts.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
