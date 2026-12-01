---
description: "The compaction package group: backend-independent compaction seam, LLM summarization backend, image offloading, tool-result pruning, and the /compact command."
kind: "package-group"
---

# compaction/ — Context Compaction and Pruning

English | [中文](README.zh.md)

## Summary

The `compaction` group reduces growing session histories while preserving replayability and tool-call pairing on `session.surface`. It separates the backend-independent compaction service seam (`@game-agent/compaction`) from automatic and manual LLM summarization (`@game-agent/compaction-basic`), model-free tool-result truncation (`@game-agent/compaction-tool-result-pruner`), request image offloading (`@game-agent/compaction-image-offload`), and the human `/compact` command (`@game-agent/command-compact`). Durable `compaction/*` log events remain off the derived surface while `replace` mutations swap older nodes for checkpoints or trimmed payloads.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Mount `@game-agent/compaction-basic` as the default `ctx.compaction` provider, optionally pair it with the pruner, image offloader, and `/compact` command, or implement `CompactionEngine` directly:

| Package | Entry / `ctx` key | Role |
|---|---|---|
| [`compaction/`](compaction/README.md) | `ctx.compaction` (`CompactionEngine`) | Abstract compaction seam, `compaction/*` log vocabulary, `compactCheckpointSource`, and tool-pairing edge checks |
| [`compaction-basic/`](compaction-basic/README.md) | `BasicCompactionEngine` | Token-meter pressure, model-switch, overflow-recovery, and `/compact` LLM summarization backend |
| [`compaction-image-offload/`](compaction-image-offload/README.md) | `compaction-image-offload` | Durable `image/offload` projection and recovery listener on `IMAGE_OFFLOAD_REQUIRED` |
| [`compaction-tool-result-pruner/`](compaction-tool-result-pruner/README.md) | `ctx.toolResultPruner` | Model-free head/middle/tail Unicode-code-point pruning for oversized `tool/result` nodes |
| [`command-compact/`](command-compact/README.md) | `command-compact` | Human-facing `/compact` slash command delegating to `ctx.compaction.compactNow` |

<a id="related-documentation"></a>
## Related documentation

- [Session Subsystem](../../docs/subsystems/session.md) — cross-package view of persistence, projections, compaction, and context assembly.
- [`@game-agent/session`](../core/session/README.md) — append-only session log, `SessionSurface` `replace` semantics, and replay validation.
- [`@game-agent/token-meter`](../llm/token-meter/README.md) — unified token pricing (`ctx.tokenMeter`) consumed by pressure selection and pruning shadow prices.
- [`@game-agent/commands`](../interaction/commands/README.md) — slash-command registry hosting `/compact`.

<a id="dev-note"></a>
## Dev Note

None.
