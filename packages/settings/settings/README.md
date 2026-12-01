---
description: "Config-schema projection (ctx.settings) for live volatile forms, secret redaction, optimistic revision checks, and profile patch writes."
kind: "package-reference"
---

# @game-agent/settings

English | [中文](README.zh.md)

## Summary

`@game-agent/settings` registers `SettingsForms` as `ctx.settings`, projecting active plugin `Config` schemas into live-editable forms persisted through `ctx.configEditor`. Operators and UI controllers (`@game-agent/api-settings-controller`) read `describe({ redactSecrets: true })` to obtain schemas, resolved values, inherited bases, user overrides, and redacted secret positions, then submit `update`, `replace`, or path-addressed `mutate` edits guarded by `expectedRevision`. It requires both `configEditor` and `profileContext`, and disables itself in `@game-agent/base` when `profileContext` is absent. Only schema nodes marked `volatile` are editable through this service.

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

Use `@game-agent/settings` when a host or UI surface needs schema-driven live configuration forms (`volatile` fields only) over the active profile's `game-agent.patch.yml` without restarting plugins. Avoid it for non-volatile startup configuration or headless runs without a `profileContext`; use direct YAML overlays (`--patch`) or `@game-agent/config-editor` instead.

### Minimal configuration

`@game-agent/base` mounts `@game-agent/settings` automatically under id `settings` (with `disabled: !!js "!ctx.get('profileContext')"`). Mount `SettingsForms` directly after `configEditor` and `profileContext` are registered; it takes no `Config` schema of its own (`src/index.ts`):

```ts
import SettingsForms from '@game-agent/settings'

ctx.plugin(SettingsForms)

const forms = ctx.settings.describe({ redactSecrets: true })
await ctx.settings.mutate('llm-messages', [{ op: 'set', path: ['model'], value: 'gpt-4o' }], forms[0]?.revision)
```

Plugins can hide or re-enable auto-generated UI pages per fiber using `ctx.settings.configure({ auto: false })`, registering the returned disposer as an effect.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`SettingsForms` (`static inject = ['configEditor', 'profileContext']`) queries `configEditor.configuration()` for active fibers with a `@game-agent/schema` `Config`, filters each schema down to `volatile` branches via `volatileForm` (`src/schema.ts`), tracks per-entry content revisions, and emits `'settings/document-updated'` whenever raw config, schema, or `configure()` page policy changes. On `describe({ redactSecrets: true })`, `redactSecrets` (`src/redact.ts`) removes `role('secret')` fields from `value`, `base`, and `user` while recording `{ path, set }` slots so remote callers can issue `mutate` `SettingsPathOp` (`set` / `unset`) edits without erasing unreturned secrets. Every write validates JSON-shaped input (`cloneJsonShaped`), rejects non-volatile paths, checks `expectedRevision` inside `configEditor.edit(...)` (throwing `SettingsConflictError` with `code = 'SETTINGS_CONFLICT'` on mismatch), and strips volatile subtrees before merging so non-volatile fields stay intact. After `loader.await()`, `importLegacyDocument()` migrates any legacy `$GAME_AGENT_HOME/settings.yaml` to `settings.yaml.imported` and imports its sections (mapping `ui-developer-tools`, `ui-onboarding`, and `shell`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `SettingsForms` (`ctx.settings`), `SettingsConflictError`, `describe`, `update`, `replace`, `mutate`, legacy `settings.yaml` import |
| [`src/schema.ts`](src/schema.ts) | `plainConfig`, `volatileForm`, `projectForm`, and `isVolatilePath` helpers |
| [`src/redact.ts`](src/redact.ts) | `redactSecrets`, `RedactedSecret`, and `RedactedValue` stripping `role('secret')` fields |
| [`src/types.ts`](src/types.ts) | Client-safe wire types (`SettingsNamespace`, `SettingsNamespaceView`, `SettingsPathOpView`, `SettingsDescribeValue`) and `'settings/document-updated'` event |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/settings/`](../README.md) — group overview for settings forms.
- [`@game-agent/config-editor`](../../boot/config-editor/README.md) — underlying patch-file editor injected by `SettingsForms`.
- [`@game-agent/api-settings-controller`](../../api/settings-controller/README.md) — Typert Remote BFF controller exposing `ctx.settings` over RPC.
- [`@game-agent/schema`](../../kernel/schema/README.md) — `volatile()` and `role('secret')` schema markers.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through live `Volatile` `Config` updates written to model-routing, persona, or tool plugins (`@game-agent/agent-default-model`, `@game-agent/llm-messages-api-key`, `@game-agent/system-prompt`) without restarting the process; this package inserts no prompts or tools of its own.

#### KV Cache effect

This package has no direct KV Cache impact; editing a volatile system-prompt or model selection field at runtime can alter subsequent turns' prompt prefixes or model routes once committed.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect live-form filtering, secret redaction, and optimistic concurrency guarantees.

- **Volatile fields only**: `volatileForm` projects only schema branches under `.volatile()`; plugins or fields lacking `.volatile()` cannot be edited through `SettingsForms` and reject with an error.
- **Requires `configEditor` and `profileContext`**: Profiles without a `profileContext` (such as non-profile boots) cannot activate `SettingsForms`; `base` disables the `settings` row when `profileContext` is absent.
- **JSON-only write payloads**: `cloneJsonShaped` rejects non-plain objects, `undefined` array elements, circular references, and non-finite numbers (`NaN`, `Infinity`) before merging into YAML patches.
- **Revision-guarded writes (`SETTINGS_CONFLICT`)**: Concurrent edits or unvalidated revisions throw `SettingsConflictError` (`SETTINGS_CONFLICT`), requiring the caller to re-read `describe()` before retrying.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
