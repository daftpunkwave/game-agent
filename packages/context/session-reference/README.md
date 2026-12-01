---
description: "Resolve cross-session snapshot references into byte-bounded, tag-safe untrusted context blocks with spill fallbacks."
kind: "package-reference"
---

# @game-agent/session-reference

English | [中文](README.zh.md)

## Summary

`@game-agent/session-reference` provides `SessionReferenceResolver` (`ctx.sessionReferenceResolver`) for safely citing up to three prior sessions inside a user message (`session://` URIs). It discovers labeled candidates via `sessionQuery`, projects surface transcripts cleanly, enforces UTF-8 byte budgets relative to the active model (with a 64 KiB floor), spills oversized payloads via `@game-agent/spill`, and serializes referenced history as untrusted data.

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

### When to choose it

Mount `@game-agent/session-reference` when users or UI hosts reference earlier sessions (`formatSessionReferenceMention`) and need bounded, tag-safe transcript snapshots without letting historical text masquerade as system authority.

### Minimal configuration

`@game-agent/session-reference` exports `SessionReferenceResolver` (`inject = ['sessionQuery', 'sessions', 'sessionProjections']`) and exposes Typert remote methods via `./typert` / `./remote`. All fields in [`src/config.ts`](src/config.ts) and [`src/index.ts`](src/index.ts) carry defaults:

```yaml
- id: session-reference
  name: '@game-agent/session-reference'
  config:
    maxReferences: 3
    candidateLimit: 20
```

| Field | Default | Purpose |
|---|---|---|
| `maxReferences` | `MAX_REFERENCES` (`3`) | Maximum distinct source sessions referenced in one user message (`1..3`) |
| `candidateLimit` | `DEFAULT_CANDIDATE_LIMIT` | Maximum discovery candidates returned to host pickers |
| `maxReferenceBytes` | Model-relative (64 KiB floor) | Explicit UTF-8 byte cap per referenced session when set |
| `referenceContextFraction` | `DEFAULT_REFERENCE_CONTEXT_FRACTION` | Fraction of active model context allocated to reference snapshots |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`listCandidates` indexes searchable labels from `sessionQuery` and title projections (`@game-agent/util-text-search`). On message preparation (`prepare`), `retainReferencedSession` projects the target session's surface messages (skipping synthetic compaction checkpoints), trims to the resolved byte budget, calls `prepareReferenceOmission` to spill full text via `ctx.spillStore` when omitted (`REFERENCE_WARNING`), and wraps output through `stringifyTagSafeJson` (`serialization.ts`) so source content cannot close or inject XML-like prompt tags.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionReferenceResolver` (`ctx.sessionReferenceResolver`), Remote candidate listing, `prepare` pipeline |
| [`src/config.ts`](src/config.ts) | `MAX_REFERENCES`, defaults, `Config`, and `SessionReferenceError` |
| [`src/projection.ts`](src/projection.ts) | `retainReferencedSession` surface extraction and budget retention |
| [`src/spill.ts`](src/spill.ts) | `prepareReferenceOmission` and `REFERENCE_WARNING` spill fallback |
| [`src/serialization.ts`](src/serialization.ts) | `stringifyTagSafeJson` escaping XML-like tag sequences |
| [`src/uri.ts`](src/uri.ts) | `SESSION_REFERENCE_SCHEME` URI/mention encoding and parsing |
| [`src/types.ts`](src/types.ts) | Client-safe request/candidate/prepared message types (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`context/`](../README.md) — group overview of context providers.
- [`@game-agent/session-query`](../../session-query/session-query/README.md) — candidate discovery service injected by `SessionReferenceResolver`.
- [`@game-agent/spill`](../../spill/spill/README.md) — stores full omitted transcript text behind retrievable spill paths.

-----

<a id="model-experience"></a>
## Model Experience

### User message session-reference blocks (`prepare`)

#### What the model sees

Referenced sessions appear in user turns as tag-safe structured JSON snapshots wrapped in untrusted data framing (with optional spill warnings and spill file paths when content exceeds the per-reference byte budget).

#### Token effect

At most `maxReferences` (`3`) snapshots enter a user turn, bounded by `maxReferenceBytes` or `referenceContextFraction` of the selected model window (with a 64 KiB floor via `DEFAULT_MAX_REFERENCE_BYTES`).

#### KV Cache effect

Snapshots attach only to the user turn that cites them and remain durable across subsequent turns without changing the immutable system prefix.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Reference safety and sizing depend on host services and budget caps:

- Hard limit `MAX_REFERENCES` (`3`) rejects messages citing more than three distinct sessions.
- Requires `ctx.sessionQuery`, `ctx.sessions`, and `ctx.sessionProjections` to discover and project source transcripts cleanly.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
