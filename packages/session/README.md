---
description: "The session package group: versioned Session format codecs/migrations, JSONL/SQLite persistence, checkpoints, projections, titles, telemetry, and working directory."
kind: "package-group"
---

# session/ — Persistence, Format Migrations, Projections, and Telemetry

English | [中文](README.zh.md)

## Summary

The `session` group builds durability, schema evolution, incremental state projections, telemetry export, and workspace anchoring on top of [`@game-agent/session`](../core/session/README.md). It splits cleanly into versioned format/migration codecs (`session-format*`), durable storage seams and JSONL/SQLite providers (`session-persistence*`, `session-checkpoint-policy`), log-folded projections (`session-projection*`, `session-stats`, `session-title`, `session-turn-outline`), the shared run-event projection (`session-run-events`), quotation controls (`message-quotes`), OTLP telemetry capture (`session-telemetry*`), and `working-directory`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Twenty packages live directly under `packages/session/`:

| Package | Service Key / Kind | Role |
|---|---|---|
| [`message-quotes/`](message-quotes/README.md) | Plugin (`package-reference`) | Selection quotation controls and Markdown blockquote rendering on the Client |
| [`session-format/`](session-format/README.md) | Library (`package-library`) | Pure streaming adjacent format migration chain and catalog machinery |
| [`session-format-catalog/`](session-format-catalog/README.md) | Library (`package-library`) | Build-static first-party codec and migration catalog (`v0` → `v4`) |
| [`session-format-v0-to-v1/`](session-format-v0-to-v1/README.md) | Library (`package-library`) | Frozen `v0` codec and identity migration into shared `v1` layout |
| [`session-format-v1-to-v2/`](session-format-v1-to-v2/README.md) | Library (`package-library`) | Frozen `v1` codec and assistant-stream migration into `v2` |
| [`session-format-v2-to-v3/`](session-format-v2-to-v3/README.md) | Library (`package-library`) | Released `v2` codec and system-prompt/canonical-envelope migration into `v3` |
| [`session-format-v3-to-v4/`](session-format-v3-to-v4/README.md) | Library (`package-library`) | Released `v3` codec and native tool-role migration into `v4` |
| [`session-persistence/`](session-persistence/README.md) | `ctx.sessionPersistence` (`package-reference`) | Abstract durable session storage seam and shared fail-closed validation contracts |
| [`session-persistence-jsonl/`](session-persistence-jsonl/README.md) | `ctx.sessionPersistence` (`package-reference`) | Generation-addressed JSONL backend with optional `zstd` compression and cross-process lease locks |
| [`session-persistence-sqlite/`](session-persistence-sqlite/README.md) | `ctx.sessionPersistence` (`package-reference`) | SQLite event-frame backend with legacy JSONL import and group commit |
| [`session-checkpoint-policy/`](session-checkpoint-policy/README.md) | Plugin (`package-reference`) | Semantic flush checkpoints before model calls, tool dispatches, and finished steps |
| [`session-projection/`](session-projection/README.md) | `ctx.sessionProjections` (`package-reference`) | Extensible incremental session-log fold registry shared by UI and context plugins |
| [`session-projection-cache/`](session-projection-cache/README.md) | `ctx.sessionProjectionCache` (`package-reference`) | Throttled durable checkpoint cache for projection state across restarts |
| [`session-stats/`](session-stats/README.md) | Plugin (`package-reference`) | Registers whole-log `sessionStats` counts and wall-time projection unit |
| [`session-title/`](session-title/README.md) | `ctx.sessionTitle` (`package-reference`) | Durable log-backed session titles with deterministic fallback and provider registry |
| [`session-turn-outline/`](session-turn-outline/README.md) | Plugin (`package-reference`) | Registers whole-log `turnOutline` projection unit for turn navigation |
| [`session-run-events/`](session-run-events/README.md) | Library (`package-library`) | Pure projection of committed events into bounded run events, shared by headless `--json` and remote clients |
| [`session-telemetry/`](session-telemetry/README.md) | `ctx.sessionTelemetry` (`package-library`) | Session event capture, redaction, and handoff seam to reporting backends |
| [`session-telemetry-otel/`](session-telemetry-otel/README.md) | Plugin (`package-reference`) | Feedback-authorized OpenTelemetry HTTP log backend over `ctx.otel` |
| [`working-directory/`](working-directory/README.md) | `ctx.workingDirectory` (`package-reference`) | Per-session working directory persistence, access policy, and model context |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`session-query/`](../session-query/README.md) — combined session history reads and SQLite FTS5 full-text search.
- [Session Subsystem](../../docs/subsystems/session.md) — durability, migrations, and projection lifecycle.

<a id="dev-note"></a>
## Dev Note

None.
