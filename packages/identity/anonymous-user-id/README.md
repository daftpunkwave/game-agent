---
description: "Create and persist a stable random AnonymousUserId UUID in .anonymous-user-id under gameAgentHome."
kind: "package-library"
---

# @game-agent/anonymous-user-id

English | [中文](README.zh.md)

## Summary

`@game-agent/anonymous-user-id` generates, caches on disk, and returns a branded `AnonymousUserId` UUID representing one local **game-agent** installation. Consumers call `getOrCreateAnonymousUserId` to read `.anonymous-user-id` under `$GAME_AGENT_HOME` (or an explicit `gameAgentHome` path) and create it atomically on first use without sending network requests or collecting personal data.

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

Use `@game-agent/anonymous-user-id` in telemetry, launcher diagnostics, or CLI helpers that need a stable installation identifier across restarts without binding to OS usernames or API credentials. It exports plain Node.js functions and types with no kernel plugin registration.

### Entry point

Import `getOrCreateAnonymousUserId` and `AnonymousUserId` from [`src/index.ts`](src/index.ts):

```ts
import { getOrCreateAnonymousUserId } from '@game-agent/anonymous-user-id'

const installId = await getOrCreateAnonymousUserId()
const customId = await getOrCreateAnonymousUserId({ gameAgentHome: '/custom/home' })
```

On success it returns the trimmed branded UUID read from or written to `ANONYMOUS_USER_ID_FILE_NAME` (`.anonymous-user-id`); filesystem errors propagate from `node:fs`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`getOrCreateAnonymousUserId` resolves `gameAgentHome` through `@game-agent/home-paths`, reads `.anonymous-user-id` if present and non-empty, or creates the directory tree and generates a fresh `randomUUID()` (`node:crypto`), returning the branded string typed with `@game-agent/brand`. Concurrent first-run callers tolerate `EEXIST` races by re-reading the surviving file.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `AnonymousUserId`, `ANONYMOUS_USER_ID_FILE_NAME`, `AnonymousUserIdOptions`, and `getOrCreateAnonymousUserId` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`identity/`](../README.md) — group overview.
- [`@game-agent/home-paths`](../../util/home-paths/README.md) — resolves default `$GAME_AGENT_HOME` paths.
- [`@game-agent/telemetry-otel`](../../telemetry/otel/README.md) — OpenTelemetry transport that attaches installation attributes.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/anonymous-user-id` only reads or writes `.anonymous-user-id` on disk and exposes no prompts, messages, or tools to models.

#### KV Cache effect

This package never enters prompt prefixes or dynamic turn context, so it has zero KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current constraints follow local-file persistence semantics:

- Deleting `$GAME_AGENT_HOME/.anonymous-user-id` resets the installation identity to a fresh random UUID on next call.
- Requires filesystem access via `node:fs`; unusable inside strict browser-only environments.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
