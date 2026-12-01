---
description: "Log-backed session title service (ctx.sessionTitle) with UTF-8 deterministic fallbacks, rename commands, and title providers."
kind: "package-reference"
---

# @game-agent/session-title

English | [中文](README.zh.md)

## Summary

`@game-agent/session-title` provides `SessionTitleService` (`ctx.sessionTitle`, `inject = ['sessions', 'sessionProjections', 'agents']`), maintaining durable human-readable session titles via the `title` projection (`titleProjectionDefinition`). When explicit provider hooks (`register`) or manual renames (`rename`) are absent, it synthesizes UTF-8-bounded fallback titles from initial user text (`fallbackSessionTitle`), strips unsafe OSC terminal sequences (`normalize.ts`), and publishes client-safe `./types` and `./client` definitions.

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

Mount `@game-agent/session-title` whenever session lists or sidebar panels display conversation titles (`title` projection key) backed by durable session events and bounded fallbacks. Browser consumers import types only via `./client` or `./types`.

### Minimal configuration

`@game-agent/session-title` requires all three positive integer length budgets in [`src/index.ts`](src/index.ts):

```yaml
- id: session-title
  name: '@game-agent/session-title'
  config:
    fallbackMaxWords: 12
    fallbackMaxBytes: 96
    maxTitleBytes: 120
```

| Field | Default | Purpose |
|---|---|---|
| `fallbackMaxWords` | (required) | Maximum whitespace-delimited words in deterministic fallback titles |
| `fallbackMaxBytes` | (required) | Maximum UTF-8 bytes allowed in fallback titles |
| `maxTitleBytes` | (required) | Maximum UTF-8 bytes accepted for explicit renames or generated titles |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`normalize.ts` strips OSC escape sequences (`normalizeSessionTitle`) and truncates cleanly without splitting multi-byte UTF-8 characters (`truncateTitleUtf8`). `SessionTitleService` coordinates registered asynchronous `SessionTitleProvider` generators (`refresh`, `register`) while immediately supplying `fallbackSessionTitle` and persisting durable `rename` events folded cleanly by `foldSessionTitle`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SessionTitleService` (`ctx.sessionTitle`), `Config`, `titleProjectionDefinition`, `rename`/`refresh`/`register` |
| [`src/normalize.ts`](src/normalize.ts) | `truncateTitleUtf8`, `normalizeSessionTitle`, `fallbackSessionTitle` |
| [`src/types.ts`](src/types.ts) & [`src/client.ts`](src/client.ts) | Pure `TitleProjection` key and provider event types (`./types`, `./client`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence and projections.
- [`@game-agent/session-projection`](../session-projection/README.md) — projection host maintaining the `title` key.
- [`@game-agent/api-session-controller`](../../api/session-controller/README.md) — exposes session titles and rename actions over Remote RPC.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-title` derives or persists session titles out-of-band on `ctx.sessionTitle` without adding system prompts or model tools to agent loops.

#### KV Cache effect

This service reads durable session events and writes title metadata outside model turn history, preserving KV Cache prefixes completely.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Configuration validation and asynchronous title providers impose strict requirements:

- `Config` rejects omission of any of `fallbackMaxWords`, `fallbackMaxBytes`, or `maxTitleBytes` (positive integers required).
- Requires `sessions`, `sessionProjections`, and `agents`; automatic provider generation stays deterministic-fallback-only unless an external `SessionTitleProvider` registers via `register()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
