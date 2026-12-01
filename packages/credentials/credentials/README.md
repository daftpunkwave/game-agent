---
description: "Abstract credential seam (ctx.credentials): symbolic CredentialRef references, plugin-scoped CredentialKey records, API-key syntax checks, and change events."
kind: "package-reference"
---

# @game-agent/credentials

English | [中文](README.zh.md)

## Summary

`@game-agent/credentials` defines the `ctx.credentials` service seam so configuration files store environment-variable references (`CredentialRef`) or plugin-owned record addresses (`CredentialKey`) instead of plaintext secrets. Consumers resolve secrets once per operation via `resolveCredentialRef` or `ctx.credentials`, while configuration UIs inspect masked presence metadata without reading full values. Choose this package when building a plugin or credential provider; mount a concrete provider such as `@game-agent/credentials-local` in runtime compositions. Ambient environment changes outside a provider are not observable through events.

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

Plugins depend on `@game-agent/credentials` to brand key addresses, resolve configured references per operation, validate API keys before building HTTP headers, and read or rotate plugin-owned credential records.

### When to choose it

Use `@game-agent/credentials` whenever a plugin needs credentials or implements a storage backend, and import `@game-agent/credentials/types` in browser or client code so Kernel `Context` augmentations are not pulled into client bundles. For interactive OAuth or login prompts, pair it with [`@game-agent/authorization`](../authorization/README.md); for local file persistence, mount [`@game-agent/credentials-local`](../credentials-local/README.md).

### Minimal configuration

This package exports the abstract `CredentialProvider` base class and helpers without a standalone plugin `Config` schema; consumer plugins resolve references through `resolveCredentialRef(ctx, ref)` or inject `credentials`:

```ts
import { credentialRef, resolveCredentialRef, normalizeApiKey } from '@game-agent/credentials'
import type { Context } from '@game-agent/kernel'

const ref = credentialRef('MODEL_API_KEY')
const raw = await resolveCredentialRef(ctx, ref)
if (raw !== undefined) {
  const checked = normalizeApiKey(raw)
  if (!checked.ok) throw new Error(`Invalid API key: ${checked.reason}`)
}
```

See [`src/index.ts`](src/index.ts) for the full `CredentialProvider` contract, [`src/types.ts`](src/types.ts) for client-safe types and Kernel events, and [`src/api-key.ts`](src/api-key.ts) for header-safe key validation.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `@game-agent/credentials` separates the two key spaces and isolates listener failures; the consumer API is summarized in [Use this package](#use-this-package).

### Design concept

The seam enforces two syntactically disjoint key spaces using [`@game-agent/brand`](../../util/brand/README.md): `CredentialRef` matches POSIX identifiers (`/^[A-Za-z_][A-Za-z0-9_]*$/`) for layered reference resolution, while `CredentialKey` uses `<scope>/<id>` (`/^[a-z][a-z0-9-]*$/` per segment) so stored `api-key` and opaque `grant` records are partitioned by owning plugin and never collide with reference names. When `ctx.credentials` is mounted, `resolveCredentialRef` and `credentialRefConfigured` treat it as authoritative even when unset; only compositions with no `credentials` service fall back to `@game-agent/launch-environment`. Committed store changes fan out `credentials/reference-updated` or `credentials/record-updated` with contained sync/async listener failure logging so broken observers never mask durable writes.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `CredentialProvider` service definition, `resolveCredentialRef`, `credentialRefConfigured`, and key branding helpers |
| [`src/types.ts`](src/types.ts) | Client-safe `CredentialRef`, `CredentialKey`, `CredentialRecord`, `CredentialInfo`, and Kernel `Events` declarations |
| [`src/api-key.ts`](src/api-key.ts) | `normalizeApiKey` printable non-space ASCII validator (`/^[\x21-\x7E]+$/`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/credentials-local`](../credentials-local/README.md) — concrete YAML-and-env provider implementing `CredentialProvider`.
- [`@game-agent/authorization`](../authorization/README.md) — human-in-the-loop credential flows committing `CredentialRecord` values.
- [`@game-agent/messages-auth`](../../llm/messages-auth/README.md) — request authentication consumer resolving credential references per LLM call.
- [`@game-agent/launch-environment`](../../util/launch-environment/README.md) — captured launch-time process and `.env` fallback layer.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/credentials` defines an abstract secret-reference seam and record store whose values never enter prompts or model-visible schemas.

#### KV Cache effect

None; resolving references, validating API keys, or emitting credential change events leaves system prompts, tool schemas, and message prefixes unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

This package defines only the abstract service contract and relies on mounted providers for durable storage and key-space semantics:

- Mounting `@game-agent/credentials` alone provides no runtime backend; compositions must load a concrete `CredentialProvider` such as [`@game-agent/credentials-local`](../credentials-local/README.md).
- `CredentialProvider` provides `listRecords()` for `<scope>/<id>` records but deliberately omits reference enumeration (`CredentialRef`), so configuration UIs must discover expected references from settings schemas.
- Ambient process-environment mutations outside a mounted provider are unobservable and never emit `credentials/reference-updated`.
- `GrantRecord.payload` is opaque to the seam; only JSON round-trip survival is required by providers, while payload schema validation remains the owning plugin's responsibility.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
