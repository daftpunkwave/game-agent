---
description: "Frozen released-v1/v2 Session codecs and assistant-stream compaction migration from format v1 to v2."
kind: "package-library"
---

# @game-agent/session-format-v1-to-v2

English | [中文](README.zh.md)

## Summary

`@game-agent/session-format-v1-to-v2` freezes the `v2` Session codec (`releasedV2SessionFormatCodec`), `RELEASED_V2_EVENT_DISPOSITIONS`, and the adjacent `sessionFormatV1ToV2` migration. Built over `@game-agent/session-format`, `@game-agent/session-format-v0-to-v1`, and `@game-agent/llm` (`AssistantStreamAccumulator`), it folds verbose legacy assistant stream chunks into compact `AssistantStreamRecord` runs while enforcing strict `v2` header and relationship checks.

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

Use `@game-agent/session-format-v1-to-v2` within `@game-agent/session-format-catalog`, `@game-agent/session-format-v2-to-v3`, or migration tests targeting released `v1` / `v2` artifacts. It exports plain library codecs and validators without a kernel plugin interface.

### Entry point

Import `sessionFormatV1ToV2`, `releasedV2SessionFormatCodec`, or `restoreReleasedV2Artifact` from [`src/index.ts`](src/index.ts):

```ts
import { releasedV2SessionFormatCodec, sessionFormatV1ToV2 } from '@game-agent/session-format-v1-to-v2'
```

Unrecognized event shapes or mismatched stream sequences raise `SessionFormatError` or `SessionFormatUnsupportedMigrationError` cleanly.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Format `v2` replaces fine-grained raw assistant token events with losslessly replayable `AssistantStreamRecord` payloads assembled via `@game-agent/llm` (`AssistantStreamAccumulator`). `validation.ts` verifies `v2` headers and keys (`assertReleasedV2Header`), while `src/testing/validation.ts` provides physical/logical `v2` assertion helpers backed by `BlockAssembler` and `expandAssistantStream`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting `v1` codec, `v2` codec, dispositions, and `v1→v2` migration |
| [`src/codec.ts`](src/codec.ts) | Frozen `releasedV2SessionFormatCodec` implementation |
| [`src/migration.ts`](src/migration.ts) | `sessionFormatV1ToV2` compacting assistant streams into `v2` records |
| [`src/dispositions.ts`](src/dispositions.ts) | `RELEASED_V2_EVENT_DISPOSITIONS` payload mapping |
| [`src/validation.ts`](src/validation.ts) | `assertReleasedV2Header`, key validation, and `restoreReleasedV2Artifact` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and migration packages.
- [`@game-agent/session-format-v0-to-v1`](../session-format-v0-to-v1/README.md) — preceding migration step feeding `v1` artifacts.
- [`@game-agent/session-format-v2-to-v3`](../session-format-v2-to-v3/README.md) — succeeding migration step (`v2` → `v3`).

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-format-v1-to-v2` migrates persisted storage records and assistant stream representations offline without introducing prompts or tools.

#### KV Cache effect

Runs strictly during log restoration and migration; has zero runtime impact on KV Cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Adjacent `v1` → `v2` compaction obeys strict fail-closed constraints:

- Handles only `v1` → `v2` transformations; older `v0` logs must pass `@game-agent/session-format-v0-to-v1` first.
- Assumes assistant stream sequences can be reassembled losslessly via `@game-agent/llm`'s `AssistantStreamAccumulator`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
