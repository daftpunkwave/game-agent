---
description: "Frozen released-v0 Session codec, strict v0/v1 payload validation, and deterministic identity migration into v1."
kind: "package-library"
---

# @game-agent/session-format-v0-to-v1

English | [中文](README.zh.md)

## Summary

`@game-agent/session-format-v0-to-v1` freezes the historical Session `v0` and `v1` codecs (`releasedV0SessionFormatCodec`, `releasedV1SessionFormatCodec`), payload disposition tables (`RELEASED_V0_EVENT_DISPOSITIONS`), and the adjacent `sessionFormatV0ToV1` migration into shared-layout `v1`. Consumers invoke it through `@game-agent/session-format-catalog` to restore legacy session logs deterministically with strict structural, coordinate, and relationship validation.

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

Use `@game-agent/session-format-v0-to-v1` inside format catalogs (`@game-agent/session-format-catalog`), adjacent upgrade chains (`@game-agent/session-format-v1-to-v2`), or format verification tests restoring released `v0` or `v1` session files. It exports plain migration codecs with no kernel plugin registration.

### Entry point

Import `sessionFormatV0ToV1`, `releasedV0SessionFormatCodec`, `releasedV1SessionFormatCodec`, or `restoreReleasedV1Artifact` from [`src/index.ts`](src/index.ts):

```ts
import { releasedV0SessionFormatCodec, releasedV1SessionFormatCodec, sessionFormatV0ToV1 } from '@game-agent/session-format-v0-to-v1'
```

Validation rejects malformed coordinates, retired payload shapes, or broken event links via `SessionFormatError` or `SessionFormatUnsupportedMigrationError` from `@game-agent/session-format`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Freezing historical codecs in dedicated version packages prevents ongoing core session changes from accidentally mutating how released `v0` and `v1` logs are parsed. Every released event type carries an explicit disposition entry (`dispositions.ts`), while `payload-validation.ts`, `relationships.ts`, and `validation.ts` enforce strict historical invariants before streaming into `v1`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public exports assembling codecs, dispositions, validation, and `v0→v1` migration |
| [`src/codec.ts`](src/codec.ts) | Frozen `releasedV0SessionFormatCodec` and `releasedV1SessionFormatCodec` |
| [`src/migration.ts`](src/migration.ts) | `sessionFormatV0ToV1` identity migration into shared-layout `v1` |
| [`src/dispositions.ts`](src/dispositions.ts) | `RELEASED_V0_EVENT_DISPOSITIONS` and event type list |
| [`src/payload-validation.ts`](src/payload-validation.ts) & [`src/relationships.ts`](src/relationships.ts) | Strict `v0`/`v1` event payload and graph relationship assertions |
| [`src/validation.ts`](src/validation.ts) | Header, coordinate, and surface metadata validators (`restoreReleasedV1Artifact`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of format codecs and storage backends.
- [`@game-agent/session-format`](../session-format/README.md) — adjacent migration engine driving `sessionFormatV0ToV1`.
- [`@game-agent/session-format-v1-to-v2`](../session-format-v1-to-v2/README.md) — next adjacent migration step (`v1` → `v2`).

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-format-v0-to-v1` performs historical storage format decoding and validation without introducing model prompts or tools.

#### KV Cache effect

Format migrations execute offline or at cold restore time, introducing zero runtime prompt or KV Cache churn.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Historical codec freezing prioritizes fail-closed fidelity over permissive parsing:

- Only covers released `v0` → `v1` layout transitions; later steps (`v2`–`v4`) live in downstream migration packages.
- Rejects malformed historical coordinates, absolute path violations (`node:path`), or unrecognized event payloads with `SessionFormatError`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
