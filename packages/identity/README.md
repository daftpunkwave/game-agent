---
description: "The identity package group: persistent anonymous installation identity for game-agent home directories."
kind: "package-group"
---

# identity/ — Installation Identity

English | [中文](README.zh.md)

## Summary

The `identity` group provides per-installation pseudonymous identifiers persisted under the **game-agent** home directory. It currently contains [`@game-agent/anonymous-user-id`](anonymous-user-id/README.md), a small library used by telemetry and diagnostics consumers that need a stable machine-local ID without collecting user account credentials.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

One direct library lives under `packages/identity/`:

| Package | Role |
|---|---|
| [`anonymous-user-id/`](anonymous-user-id/README.md) | `@game-agent/anonymous-user-id` — persistent random `.anonymous-user-id` UUID helper under `$GAME_AGENT_HOME` |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`telemetry/`](../telemetry/README.md) — structured trace and OpenTelemetry reporting consumers.

<a id="dev-note"></a>
## Dev Note

None.
