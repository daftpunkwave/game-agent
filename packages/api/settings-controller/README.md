---
description: Exposes Typert RPC endpoints for runtime settings management and credential operations.
kind: package-reference
---

# Settings Controller

English | [中文](README.zh.md)

## Summary

`@game-agent/api-settings-controller` provides `SettingsController` (`ctx.settingsController`) and `CredentialsController` (`ctx.credentialsController`) so local and remote clients can inspect schemas, mutate settings safely, open settings documents, and manage stored credentials.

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

Register the plugin in a container that already provides `typert`, `settings`, and `credentials` services.

```ts
import * as settingsController from '@game-agent/api-settings-controller'

app.plugin(settingsController)
```

### Key Exports and Services

- `SettingsController` (`ctx.settingsController`, namespace `settings`): Exposes `describe`, `update`, `replace`, `mutate`, and `openSettingsDocument`.
- `CredentialsController` (`ctx.credentialsController`, namespace `credentials`): Exposes credential inspection and update RPC methods.
- Types (`./types`): Exports `SettingsDocumentOpenValue` and related controller contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Source layout</summary>

Settings schema/mutation handlers live in [src/index.ts](src/index.ts), credential handlers live in [src/credentials.ts](src/credentials.ts), and shared value types live in [src/types.ts](src/types.ts).

- [src/index.ts](src/index.ts): `SettingsController` service registration and `settings` namespace methods.
- [src/credentials.ts](src/credentials.ts): `CredentialsController` service for the `credentials` namespace.
- [src/types.ts](src/types.ts): Shared types including `SettingsDocumentOpenValue`.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [API Package Group](../README.md) — overview of controller and gateway packages.
- [API & SDK Subsystem](../../../docs/subsystems/api-and-sdk.md) — Typert controller registration details.

-----

<a id="model-experience"></a>
## Model Experience

#### What the model sees

Settings and credentials remain external to the language model prompt; the model only observes runtime behavior resulting from configuration changes.

#### KV Cache effect

This control-plane package does not alter system prompts or tool schemas unless upstream configuration toggles change enabled tools or prompts.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Credential storage security and validation rely on the underlying `credentials` and `settings` kernel/runtime providers.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

See [docs/subsystems/api-and-sdk.md](../../../docs/subsystems/api-and-sdk.md) and [packages/api/README.md](../README.md) for Typert controller registration details.

</details>
