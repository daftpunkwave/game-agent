---
description: "Additive request-field registry (ctx.llmApiExtensions) letting plugins attach isolated top-level fields to provider LLM requests."
kind: "package-reference"
---

# @game-agent/llm-api-extensions

English | [中文](README.zh.md)

## Summary

`@game-agent/llm-api-extensions` provides `LlmApiExtensionRegistry` (`ctx.llmApiExtensions`), enabling plugins to contribute independent top-level JSON fields (`LlmApiExtensionMap`, `LlmApiJson`) to official provider API requests. The adapter prepares registered extensions once per request, validates field ownership, and commits delivery after HTTP acceptance cleanly.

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

Choose `@game-agent/llm-api-extensions` when a plugin needs to pass vendor-specific top-level fields through [`@game-agent/llm-messages`](../llm-messages/README.md) (or another compatible adapter) without coupling provider serialization to domain plugins.

### Minimal configuration

`@game-agent/llm-api-extensions` exports `LlmApiExtensionRegistry` as default (`ctx.llmApiExtensions`) and takes no `Config` fields (`config: {}`):

```ts
import LlmApiExtensionRegistry from '@game-agent/llm-api-extensions'

ctx.plugin(LlmApiExtensionRegistry)
```

See [`src/index.ts`](src/index.ts) for `prepare()` and provider registration methods, and [`src/types.ts`](src/types.ts) for `./types` interfaces.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Each extension provider registers a typed augmentation under `LlmApiExtensionMap` using `ctx.effect` lifecycle binding so fields unload cleanly when plugins stop. During request serialization (`prepareRequestExtensions` in `@game-agent/llm-messages`), the adapter collects `PreparedLlmApiExtensions`, forbids colliding top-level keys, and invokes delivery commit callbacks only once the provider HTTP call succeeds.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LlmApiExtensionRegistry` (`ctx.llmApiExtensions`) registration and transaction preparation |
| [`src/types.ts`](src/types.ts) | `LlmApiJson`, `LlmApiExtensionMap`, `LlmApiExtensionProvider`, `PreparedLlmApiExtensions` (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`llm/`](../README.md) — group overview of LLM services and adapters.
- [`@game-agent/llm-messages`](../llm-messages/README.md) — prepares and commits extensions during Messages API serialization.
- [`@game-agent/llm`](../llm/README.md) — core `LlmRuntime` streaming contract.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, when registered extensions emit provider-level top-level JSON parameters (for example routing or metadata headers inside request payloads) consumed by `@game-agent/llm-messages`; the registry itself defines no prompts or tools.

#### KV Cache effect

Purely transports additive JSON request fields prepared once per call; cacheability depends on the exact fields an external extension chooses to emit.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Extension handling enforces single-owner keys and JSON-only payloads:

- Payload values are restricted to lossless JSON (`LlmApiJson`); top-level key collisions across plugins are rejected.
- Providers must explicitly consume `ctx.llmApiExtensions` during call preparation for registered extensions to take effect.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
