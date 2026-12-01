---
description: "The settings package group: schema-derived live configuration forms, secret redaction, and profile patch edits under packages/settings/."
kind: "package-group"
---

# settings/ — Layered Runtime Settings

English | [中文](README.zh.md)

## Summary

The `settings` package group projects active plugin `Config` schemas into live-editable configuration forms backed by profile `game-agent.patch.yml` overlays. It filters schemas down to `volatile` fields, separates composition base values from user overrides, strips `role('secret')` fields before crossing wire boundaries, and enforces optimistic revision concurrency on writes. Non-volatile configuration edits and YAML file serialization remain in `@game-agent/config-editor` and `@game-agent/kernel-include`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

This group contains a single service package exposing `ctx.settings` (`SettingsForms`).

| Package | Kind | Role |
|---|---|---|
| [`settings/`](settings/README.md) | `package-reference` | `SettingsForms` (`ctx.settings`), `volatileForm` projection, `redactSecrets`, path ops, and `settings/document-updated` |

<a id="related-documentation"></a>
## Related documentation

- [API, SDK, Host, Boot, and Bundles](../../docs/subsystems/api-and-sdk.md) — how settings forms pair with `@game-agent/config-editor` and BFF controllers.
- [`@game-agent/config-editor`](../boot/config-editor/README.md) — underlying patch persistence service injected by `SettingsForms`.
- [`@game-agent/schema`](../kernel/schema/README.md) — `.volatile()` and `.role('secret')` schema metadata consumed by settings projection.

<a id="dev-note"></a>
## Dev Note

None.
