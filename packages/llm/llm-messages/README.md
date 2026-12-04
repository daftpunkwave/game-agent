---
description: "Messages API adapter library: request serialization, SSE streaming, Files API image uploads, and credential-scoped /models catalog."
kind: "package-library"
---

# @game-agent/llm-messages

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-messages` implements `MessagesAdapter` and shared host wiring (`registerMessagesProvider`) for the Anthropic Messages API protocol. As a library consumed by credential plugins such as [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.md), it exports reusable config schemas (`messagesConfigFields`, `catalogModelFields`), SSE parsing (`sse.ts`), Files API image upload/quota cleanup (`MessagesFileStore`, `MessagesFilesClient`), vision token pricing (`messagesImageTokens`), and `/models` catalog caching (`ModelListingCache`).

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

Use `@game-agent/llm-messages` inside route-authentication plugins (such as `@game-agent/llm-messages-api-key`) that bind credentials and register a Messages provider onto `ctx.llm`. Application profiles mount the credential plugin rather than mounting this library directly.

### Entry point

Import shared config schemas, resolution helpers, or provider registration helpers from [`src/index.ts`](src/index.ts):

```ts
import { messagesConfigFields, plainOptions, resolveAdapterOptions, registerMessagesProvider } from '@game-agent/llm-messages'

const options = () => resolveAdapterOptions(plainOptions(config), envSnapshot)
```

`MessagesAdapter` translates `GenerateOptions` into streaming SSE frames and normalizes provider errors cleanly via `providerError`, while `Files` operations use `MessagesFileStore` for hash-indexed reuse and automatic expiry refresh.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Request serialization (`serialize.ts`) translates system snapshots, incremental tool updates, files, and images (`images.ts`, `request-files.ts`) into the supported Messages wire subset (`wire-types.ts`), delegating image-token accounting to `image-tokens.ts` and `request-pricing.ts`. `MessagesFileStore` maintains a durable upload index (`upload-index.ts`) keyed by credential headers (`auth-headers.ts`) and deletes oldest runtime-owned uploads on quota exhaustion. `ModelListingCache` caches `/models` responses per credential and evaluates `listed-catalog.ts` client compatibility checks.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel re-exporting config schemas, adapter, Files store, pricing, and listing APIs |
| [`src/adapter.ts`](src/adapter.ts) | `MessagesAdapter` implementing `LlmAdapter` streaming lifecycle |
| [`src/config.ts`](src/config.ts) | Configuration schemas, `messagesBaseURL` for endpoint presence, and `resolveAdapterOptions` for validation |
| [`src/serialize.ts`](src/serialize.ts) & [`src/translate.ts`](src/translate.ts) | Wire request serialization and ordered SSE `StreamChunk` translation |
| [`src/files-api.ts`](src/files-api.ts) & [`src/file-store.ts`](src/file-store.ts) | Files API upload/delete client, reuse index, and quota cleanup |
| [`src/listing.ts`](src/listing.ts) & [`src/listing-cache.ts`](src/listing-cache.ts) | `GET /models` fetcher, version gating, and single-flight cache |
| [`src/image-tokens.ts`](src/image-tokens.ts) & [`src/request-pricing.ts`](src/request-pricing.ts) | Vision pixel/token pricing and image offload limits |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM adapters and auth.
- [`@game-agent/llm-messages-api-key`](../llm-messages-api-key/README.md) — API-key plugin wrapping `llm-messages`.
- [`@game-agent/llm`](../llm/README.md) — provider-neutral `LlmRuntime` service interface.

-----

<a id="model-experience"></a>
## Model Experience

### Messages request & tool framing (`serialize`, `MessagesAdapter`)

#### What the model sees

Models receive system blocks, conversation turns, tool schemas/updates, extended-thinking controls (`thinking`, `reasoningEffort`), and Files API or inline base64 images constrained to provider pixel/byte budgets.

#### Token effect

Supports up to `defaultContextWindow` (`1000000` fallback), default `maxTokens` (`256000`), bounded `maxRequestFilesBytes` (`128 MiB`), `maxInlineRequestImageBytes` (`20 MiB`), and `maxImagesPerRequest` (`600`), computing exact image tokens via `messagesImageTokens`.

#### KV Cache effect

Preserves prompt prefixes via ordered system snapshots, additive tool-update diffs (`in-history` / `addition-only`), and content-hashed Files API image reuse so uploaded image IDs remain stable across turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Protocol and provider upload bounds apply cleanly at request preparation:

- Built-in `DEFAULT_MODELS` is empty (`models.ts`); deployments must either supply explicit `models` entries or resolve a live `/models` listing.
- Single uploaded request images are capped at `MAX_IMAGE_BYTES` (`32 MiB`) and Files API beta uploads (`files-api-2025-04-14`) require endpoint support.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
