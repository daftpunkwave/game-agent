---
description: "HTTP/HTTPS server service (ctx.webServer) managing named, resource, upgrade, and fallback routes, gzip, and per-Peer index injection."
kind: "package-reference"
---

# @game-agent/host-webserver

English | [中文](README.zh.md)

## Summary

`@game-agent/host-webserver` provides `WebServer` (`ctx.webServer`), a unified HTTP or TLS HTTPS server with explicit named routes, resource routes, WebSocket upgrades, optional gzip compression, one fallback handler seat, and structured HTML index injection (`webserver/index-inject`, `renderIndexInjections`). It validates literal IP bind addresses at load time and rejects wildcard addresses (`0.0.0.0`, `::`) to prevent unintended network exposure.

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

Mount `@game-agent/host-webserver` whenever composing web routes, `/api` RPC handlers, WebSocket streams, or a static SPA host under **game-agent**. Never bind raw `node:http` servers separately in host plugins; register routes on `ctx.webServer`.

### Minimal configuration

`@game-agent/host-webserver` exports `WebServer` and validates `Config` (`host` and `port` required) in [`src/index.ts`](src/index.ts):

```yaml
- id: webserver
  name: '@game-agent/host-webserver'
  config:
    host: 127.0.0.1
    port: 3080
    compression: none
```

| Field | Default | Purpose |
|---|---|---|
| `host` | (required) | Concrete IPv4 or IPv6 literal of one local interface (wildcard addresses rejected) |
| `port` | (required) | Listen port (`0` selects an ephemeral OS-assigned port) |
| `tls` | `undefined` | Optional `{ certFile, keyFile }` PEM certificate chain and unencrypted private key for HTTPS |
| `compression` | `'none'` | Socket HTTP compression (`'none'` or `'gzip'`) |
| `compressionLevel` | `1` | Gzip DEFLATE compression level (`0..9`) |
| `compressionThresholdBytes` | `1024` | Minimum known response size eligible for gzip |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`WebServer` binds `node:http` (or `node:https` after reading TLS files eagerly before listening) inside `ctx.effect` so plugin disposal closes sockets cleanly. Requests dispatch through `webserver/authorize` (bail event), `webserver/request` / `webserver/upgrade` (waterfall events), exact path tables (`register`, `registerUpgrade`), and the single fallback seat (`registerFallback`). Index HTML rendering collects pure JSON rows via `webserver/index-inject` and injects them deterministically using `renderIndexInjections` (`injections.ts`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WebServer` (`ctx.webServer`), `Config` IP/TLS validation, route/upgrade dispatch, and lifecycle events |
| [`src/injections.ts`](src/injections.ts) | `IndexInjection` contract and `renderIndexInjections` HTML injection serializer |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`host/`](../README.md) — group overview of web host plugins.
- [`@game-agent/client-connection`](../../client/connection/README.md) — mounts `/api` RPC handlers over `webserver/request`.
- [`@game-agent/host-frontend-static`](../frontend-static/README.md) — occupies `registerFallback` to serve built SPA files.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/host-webserver` manages HTTP/HTTPS transport listeners, upgrades, and HTML index delivery without influencing model prompts or tools.

#### KV Cache effect

This package never touches LLM requests or message histories, leaving KV Cache prefixes completely unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Binding and TLS loading enforce strict safety defaults:

- Rejects wildcard addresses (`0.0.0.0`, `::`, and IPv4-mapped unspecified forms) at load time to avoid accidental exposure across all interfaces.
- TLS `certFile` and `keyFile` are read once at startup and never hot-reloaded dynamically without reloading the plugin.
- Only one fallback handler (`registerFallback`) may be active on a `WebServer` instance.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
