---
description: "The host package group: HTTP/HTTPS webserver, token cookie auth, workspace directory picking, static SPA hosting, and plugin inventory projections."
kind: "package-group"
---

# host/ — Web Host Services and Authentication

English | [中文](README.zh.md)

## Summary

The `host` group provides web-GUI hosting infrastructure for **game-agent**. [`@game-agent/host-webserver`](webserver/README.md) manages HTTP/HTTPS routes, upgrades, and HTML index injections; [`@game-agent/host-authentication-token`](authentication-token/README.md) issues launch tokens and session cookies; [`@game-agent/host-frontend-static`](frontend-static/README.md) serves built SPA assets safely; [`@game-agent/host-directory-picker`](directory-picker/README.md) defines the workspace-picking seam; and [`@game-agent/host-plugin-inventory`](plugin-inventory/README.md) projects live loader plugin state over Typert.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Five plugins live directly under `packages/host/`:

| Package | Service Key | Role |
|---|---|---|
| [`webserver/`](webserver/README.md) | `ctx.webServer` | HTTP/HTTPS listener, named/resource/upgrade routes, fallback seat, gzip compression, and index injection |
| [`authentication-token/`](authentication-token/README.md) | — | Launch-token authentication provider, HTTP cookie exchange, and owner `Peer` creation |
| [`directory-picker/`](directory-picker/README.md) | `ctx.directoryPicker` | Abstract workspace-directory picking seam (`native` / `browse` capabilities) |
| [`frontend-static/`](frontend-static/README.md) | — | SPA fallback route serving `index.html` and static assets with traversal checks |
| [`plugin-inventory/`](plugin-inventory/README.md) | — | Read-only Typert Remote projection (`PluginInventoryGateway`) of `ctx.loader` plugin state |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`client/`](../client/README.md) — `/api` RPC bridge and file upload handlers mounted on `ctx.webServer`.
- [`api/`](../api/README.md) — domain Remote controllers and access control served through the host.
- [API and SDK Subsystem](../../docs/subsystems/api-and-sdk.md) — host, remote gateway, and profile composition overview.

<a id="dev-note"></a>
## Dev Note

None.
