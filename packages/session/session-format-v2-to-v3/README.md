---
description: "Released V2 codec and streaming system-prompt promotion, canonical-envelope, and PTC migration into Session format V3."
kind: "package-library"
---

# @game-agent/session-format-v2-to-v3

English | [中文](README.zh.md)

## Summary

`@game-agent/session-format-v2-to-v3` provides the frozen `V3` session codec (`releasedV3SessionFormatCodec`), strict `V2` admission / `V3` canonical payload validators (`assertV3RowAdmission`, `assertV3StructuralRow`), and the adjacent `sessionFormatV2ToV3` migration. It promotes streaming system-prompt changes, rewrites events into canonical V3 envelopes cleanly, migrates PTC call records, and remaps local event coordinates (`remapEvent`).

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

Use `@game-agent/session-format-v2-to-v3` inside `@game-agent/session-format-catalog`, `@game-agent/session-format-v3-to-v4`, or format migration suites restoring `V2` or `V3` artifacts. It is a pure migration library with no kernel plugin registration.

### Entry point

Import `releasedV3SessionFormatCodec`, `sessionFormatV2ToV3`, or `restoreReleasedV3Artifact` from [`src/index.ts`](src/index.ts):

```ts
import { releasedV3SessionFormatCodec, sessionFormatV2ToV3 } from '@game-agent/session-format-v2-to-v3'
```

Unadmitted rows or invalid canonical V3 envelopes raise `SessionFormatError` or `SessionFormatUnsupportedMigrationError` deterministically.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`payload.ts` validates V2 inputs independently of live session packages so historical migrations never break when current `V4` schemas evolve. `migration.ts` hashes/promotes streaming system prompts, upgrades surface types (`SURFACE_TYPES`), converts legacy tool/PTC shapes into canonical V3 envelopes (`canonicalizeTransformedEvent`), and adjusts local event coordinates via `references.ts`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting V2 codec, V3 codec, migration, and validators |
| [`src/codec.ts`](src/codec.ts) | `releasedV3SessionFormatCodec` and `assertV3RowAdmission` |
| [`src/migration.ts`](src/migration.ts) | `sessionFormatV2ToV3` promoting system prompts and canonicalizing V3 envelopes |
| [`src/payload.ts`](src/payload.ts) | Audited `V2` admission and `V3` canonical payload validation |
| [`src/references.ts`](src/references.ts) | Local-coordinate remapper (`remapEvent`) after structural expansion |
| [`src/validation.ts`](src/validation.ts) | `assertReleasedV3Header` and `restoreReleasedV3Artifact` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and migration packages.
- [`@game-agent/session-format-v1-to-v2`](../session-format-v1-to-v2/README.md) — preceding `v1` → `v2` migration library.
- [`@game-agent/session-format-v3-to-v4`](../session-format-v3-to-v4/README.md) — final adjacent step upgrading `V3` → `V4`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-format-v2-to-v3` upgrades persisted session envelopes and coordinates offline without defining runtime prompts or tools.

#### KV Cache effect

This migration library operates strictly on stored artifacts and introduces no runtime KV Cache effects.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

V2 → V3 canonicalization enforces standalone historical independence:

- Requires contiguous upstream migration from older formats (`v0` / `v1` → `v2`) before `sessionFormatV2ToV3` applies.
- Rejects non-canonical or unrepairable V2 source shapes cleanly (`SessionFormatError`) rather than guessing intent.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
