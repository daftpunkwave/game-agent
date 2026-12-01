---
description: "Tool-role Session V3-to-V4 migration with native V4 framing, delivery validation, and child-fact propagation."
kind: "package-library"
---

# @game-agent/session-format-v3-to-v4

English | [中文](README.zh.md)

## Summary

`@game-agent/session-format-v3-to-v4` implements the final adjacent migration step into current Session format `V4`, providing `releasedV4SessionFormatCodec`, `sessionFormatV3ToV4`, `createSessionFormatV3ToV4`, `RELEASED_V3_EVENT_TYPES`, and native tool-role framing (`liftToolResult`). It upgrades V3 developer messages, system messages, plugin sources, interrupted turns, and child subagent facts cleanly while rejecting retired legacy syntax.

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

Use `@game-agent/session-format-v3-to-v4` inside `@game-agent/session-format-catalog`, `@game-agent/session-persistence-jsonl`, or persistence upgrade tests transforming released `V3` logs into `V4`. It is a library package without a kernel plugin interface.

### Entry point

Import `releasedV4SessionFormatCodec`, `sessionFormatV3ToV4`, `createSessionFormatV3ToV4`, or `restoreReleasedV4Artifact` from [`src/index.ts`](src/index.ts):

```ts
import { createSessionFormatV3ToV4, releasedV4SessionFormatCodec } from '@game-agent/session-format-v3-to-v4'
```

Retired V3 wrapper syntax, invalid tool-role pairs, or broken lifecycle relationships reject deterministically with `SessionFormatError` or `SessionFormatUnsupportedMigrationError`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Format `V4` promotes first-class tool-role messages (`tool-role.ts`), separates developer/system/message sources explicitly (`developer.ts`, `system-message.ts`, `message-sources.ts`, `sources.ts`), validates fork/lifecycle invariants cleanly even on interrupted open tails (`fork-result.ts`, `relationships.ts`), and binds historical child catalog evidence (`facts.ts`) while keeping `RELEASED_V3_EVENT_TYPES` fixed (`extension-identities.ts`) and blocking retired syntax (`retired-syntax.ts`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting V3/V4 codecs, `sessionFormatV3ToV4`, and validators |
| [`src/codec.ts`](src/codec.ts) | `releasedV4SessionFormatCodec` and `assertV4RowAdmission` |
| [`src/migration.ts`](src/migration.ts) | `sessionFormatV3ToV4` and `createSessionFormatV3ToV4` migration pipeline |
| [`src/tool-role.ts`](src/tool-role.ts) & [`src/content.ts`](src/content.ts) | `liftToolResult`, native V4 tool-role messages, and V3 content conversion |
| [`src/developer.ts`](src/developer.ts), [`src/system-message.ts`](src/system-message.ts), [`src/sources.ts`](src/sources.ts) | Developer/system framing and plugin source rewrites |
| [`src/facts.ts`](src/facts.ts) & [`src/extension-identities.ts`](src/extension-identities.ts) | Child catalog facts and frozen `RELEASED_V3_EVENT_TYPES` vocabulary |
| [`src/relationships.ts`](src/relationships.ts), [`src/retired-syntax.ts`](src/retired-syntax.ts), [`src/validation.ts`](src/validation.ts) | V4 lifecycle integrity, delivery validation, and retired syntax guards |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of session persistence and format migrations.
- [`@game-agent/session-format-catalog`](../session-format-catalog/README.md) — static catalog composing all `v0` → `v4` steps.
- [`@game-agent/session-persistence-jsonl`](../session-persistence-jsonl/README.md) — JSONL persistence backend applying `v3-to-v4` codecs.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, by lifting V3 tool-result wrappers into canonical V4 tool-role messages consumed when replayed sessions resume; the migration library itself adds no system prompts or tools.

#### KV Cache effect

Executes during cold session format upgrades only, introducing zero runtime prompt drift across active turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

V4 promotion preserves strict historical invariants and fails closed on retired syntax:

- Retired plugin wrapper syntax (`retired-syntax.ts`) triggers a hard refusal even after partial physical row recovery.
- Upgrades only from `V3`; older artifacts must run upstream `v0-to-v1`, `v1-to-v2`, and `v2-to-v3` hops first.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
