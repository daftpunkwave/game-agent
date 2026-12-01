---
description: "Type-only TypeScript declarations for package.json gameAgent metadata, plugin localization, bundles, profiles, and browser client module manifests."
kind: "package-library"
---

# @game-agent/package-manifest

English | [中文](README.zh.md)

## Summary

`@game-agent/package-manifest` provides pure TypeScript declarations with zero runtime exports for **game-agent** `package.json` metadata (`GameAgentPackageManifest`, `GameAgentManifest`, `GameAgentBundleManifest`, `GameAgentProfileManifest`, `GameAgentClientManifest`), localized plugin display fields (`LocalizedText`, `PluginLocalizedMeta`), and browser client module artifacts (`GameAgentClientModuleManifest`, `ClientModuleMeta`, `ClientBundleRequire`). Each reader package owns JSON validation and default resolution at runtime. Use this package to share manifest shapes without adding runtime dependencies.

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

Import `@game-agent/package-manifest` via `import type` (consumed by `@game-agent/app-boot` and `@game-agent/util-text-search`) whenever typing `package.json` `gameAgent` sections, `LocalizedText` plugin metadata, or compiled browser client module factories. It is a type-only library with no runtime code or kernel plugin interface.

### Entry point

Use type-only imports from `@game-agent/package-manifest` for manifest interfaces and client module factory contracts. See [`src/index.ts`](src/index.ts), [`src/types.ts`](src/types.ts), and [`src/client-module.ts`](src/client-module.ts) for every exported declaration.

```ts
import type { GameAgentPackageManifest, LocalizedText } from '@game-agent/package-manifest'

const title: LocalizedText = { en: 'World', zh: '世界' }
const manifest: GameAgentPackageManifest = {
  name: '@game-agent/example',
  version: '0.0.0',
  gameAgent: { manifestVersion: 1, bundle: { patch: './game-agent.patch.yml' } },
}
```

Because the package exports types only, importing runtime values from `@game-agent/package-manifest` yields nothing at runtime.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how manifest and client-module declarations are partitioned; public contracts are covered in [Use this package](#use-this-package).

### Design concept

[`src/index.ts`](src/index.ts) re-exports `export type` declarations from two focused files: [`src/types.ts`](src/types.ts) models `package.json` author metadata (`GameAgentPackageManifest`, `GameAgentEnginesManifest`, `GameAgentBundleManifest`, `GameAgentProfileManifest`, `GameAgentClientManifest`, `LocalizedText`, `PluginLocalizedMeta`), and [`src/client-module.ts`](src/client-module.ts) models compiled browser bundle entries and deferred stylesheet descriptors (`GameAgentClientModuleManifest`, `ClientModuleFactory`, `ClientBundleRequire`, `ClientModuleMeta`). Validation and defaults remain owned by each consuming loader or builder.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Type-only barrel re-exporting package manifest and client module declarations |
| [`src/types.ts`](src/types.ts) | `package.json` `gameAgent` metadata, `engines`, and `LocalizedText` / `PluginLocalizedMeta` types |
| [`src/client-module.ts`](src/client-module.ts) | `GameAgentClientModuleManifest`, `ClientModuleFactory`, `ClientBundleRequire`, and stylesheet metadata types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/util-text-search`](../text-search/README.md) — consumes `LocalizedText` via `localizedValues`.
- [`@game-agent/app-boot`](../../boot/app-boot/README.md) — profile and bundle loader consuming `GameAgentPackageManifest`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/package-manifest` contains type-only TypeScript declarations with no runtime execution, prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/package-manifest` emits no runtime artifacts, prompt content, or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the intentionally pure type-declaration contract:

- **No runtime exports or schema validators**: `package.json` parsing, validation, icon size/realpath checks, and default values must be implemented by each reader package.
- **Compile-time only**: Consumers must use `import type` (value imports fail or erase to empty modules).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
