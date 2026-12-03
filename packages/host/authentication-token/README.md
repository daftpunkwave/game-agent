---
description: "Default owner token authentication, HMAC-backed HTTP cookie exchange, and advertised entry URLs for host web servers."
kind: "package-reference"
---

# @game-agent/host-authentication-token

English | [中文](README.zh.md)

## Summary

`@game-agent/host-authentication-token` implements default owner authentication for **game-agent** web hosts. Injecting `['connection', 'connection.authentication', 'credentials']`, it persists a signing secret in `ctx.credentials`, exchanges launch tokens for signed HTTP session cookies, authenticates `/api` requests into owner `Peer` principals, and contributes authenticated entry URLs to `webserver/entry-url`.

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

Mount `@game-agent/host-authentication-token` on local or single-owner web deployments that need zero-configuration bearer/launch-token login and persistent signed browser cookies. Replace it with a custom `connection.authentication` provider when integrating external SSO or multi-tenant identity systems.

### Minimal configuration

`@game-agent/host-authentication-token` exports `name`, `inject`, `Config`, and `apply` in [`src/index.ts`](src/index.ts):

```yaml
- id: host-authentication-token
  name: '@game-agent/host-authentication-token'
  config:
    cookieMaxAgeDays: 30
    label: game-agent web
```

| Field | Default | Purpose |
|---|---|---|
| `cookieMaxAgeDays` | `30` | Absolute browser session cookie lifetime in days (positive integer) |
| `label` | `game-agent` | Output prefix of the access URL contributed to `webserver/entry-url`; the 401 refusal names it as the program that printed the URL. Bundles set `game-agent <profile>` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`BrowserAuth.create` (`browser-auth.ts`) stores or reads signing material through `ctx.credentials` (`@game-agent/credentials`), mints launch tokens using `randomBytes`, verifies tokens and cookies with constant-time comparison (`timingSafeEqual`) over HMAC signatures (`node:crypto`), and binds authenticated sessions onto an owner `Peer` created from `ctx.connection`. Cookie `Secure` flags follow the active `webServer` TLS protocol cleanly.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`name = 'host-authentication-token'`), `Config`, and `connection.authentication` registration |
| [`src/browser-auth.ts`](src/browser-auth.ts) | `BrowserAuth` credential persistence, launch-token exchange, and HMAC cookie validation |
| [`src/types.ts`](src/types.ts) | `ConnectionIndexRequest`, `ConnectionIndexResponse`, and interaction metadata types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`host/`](../README.md) — group overview of host web plugins.
- [`@game-agent/client-connection`](../../client/connection/README.md) — `ctx.connection` and `connection.authentication` consumer.
- [`@game-agent/credentials`](../../credentials/credentials/README.md) — credential storage seam backing signing keys.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/host-authentication-token` handles HTTP launch tokens and browser session cookies without entering model prompts or tool catalogs.

#### KV Cache effect

This package never touches LLM messages or tools, leaving KV Cache reuse completely unaffected.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Authentication design targets local/single-owner browser sessions:

- Provisions an owner-level `Peer` principal backed by `ctx.credentials` rather than per-user multi-tenant accounts.
- Requires `ctx.connection`, `ctx['connection.authentication']`, and `ctx.credentials` to be composed in the same host runtime.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
