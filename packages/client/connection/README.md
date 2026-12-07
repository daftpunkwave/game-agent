---
description: "Authenticated /api HTTP-to-fetch RPC bridge, Peer admission, DNS-rebinding trust checks, and client reconnection config."
kind: "package-reference"
---

# @game-agent/client-connection

English | [中文](README.zh.md)

## Summary

`@game-agent/client-connection` bridges Node `http` requests under `/api` into an authenticated fetch/RPC channel shared by host controllers and browser clients. It provides `HostConnectionService` (`ctx.connection`), `ConnectionAuthentication` (`ctx['connection.authentication']`), trusted authority checks (`isTrustedApiRequest`), browser `createWebConnectionRpc`, and synced reconnection backoff settings (`recovery`).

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

Choose `@game-agent/client-connection` whenever exposing host RPC or HTTP fetch routes under `/api` to a browser or authenticated client transport. Combine it with an authentication provider such as [`@game-agent/host-authentication-token`](../../host/authentication-token/README.md) to admit `Peer` identities.

On the client side, the `./client` entry provides `ctx.connection` in a browser page or Node client: `installConnection(ctx, options)` installs HTTP calls for unary Remote methods, a WebSocket factory, subscribable generation and recovery state, and the reconnect loop with backoff. `ClientTransportHooks` select the carrier: a Node client passes `fetch`, `createWebSocket`, and `streamBaseUrl`, and a test passes a decoded `rpc` such as [`@game-agent/remote-mock`](../../test-support/remote-mock/README.md). The Host revokes an API credential when its socket closes, so a Node client also passes `beforeConnect`, which the loop awaits before every reconnect attempt to exchange the launch token again; throwing `ConnectionRejectedError` there stops the Connection in the terminal `rejected` state, and any other failure is retried with backoff. Browser pages omit it because their session cookie survives socket loss. The optional `onDiagnostic` callback receives reconnect/readiness messages and credential-refresh errors. Connection remains silent when it is omitted; the browser `apply` supplies a `console.warn` wrapper. Node clients can provide a sink to format or suppress diagnostics. An installation `onDiagnostic` callback owns diagnostics for every `start`; a per-start callback is used only when the installation callback is absent. The client `apply` installs the carrier for a served page from the page location and the host-synced `recovery` timing.

### Minimal configuration

Mount `client-connection` in a kernel configuration (all fields in [`src/index.ts`](src/index.ts) and [`src/recovery-config.ts`](src/recovery-config.ts) have schema defaults):

```yaml
- id: client-connection
  name: '@game-agent/client-connection'
  config:
    trustedHosts: []
    maxRequestBodyBytes: 20971520
    recovery:
      backoffBaseMs: 500
      backoffFactor: 2
      backoffMaxMs: 10000
```

| Field | Default | Purpose |
|---|---|---|
| `trustedHosts` | `[]` | Additional trusted non-loopback `Host` header entries permitted by the DNS-rebinding trust fence |
| `maxRequestBodyBytes` | `DEFAULT_MAX_REQUEST_BODY_BYTES` | Request body size limit; checked against aggregate attachment limits when `ctx.attachments` is present |
| `recovery` | `{ backoffBaseMs: 500, backoffFactor: 2, backoffMaxMs: 10000, generationReadyWarnMs: 3000, ... }` | Volatile connection recovery timings synced to clients |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

 Incoming requests on `API_PATH` (`/api`) pass through `assertTrustedAuthority` (guarding against DNS rebinding and untrusted origins), `ConnectionAuthentication`, and the `connection/request` waterfall event before entering `bridge()` (`http-bridge.ts`). `HostConnectionService` registers RPC matchers and fetch routes, creates `Peer` principals (`invocation.peer`), and enforces image body capacity if `@game-agent/attachment` is mounted.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name = 'client-connection'`), `Config`, `connection/request` event, and barrel exports |
| [`src/rpc-host.ts`](src/rpc-host.ts) | `HostConnectionService` (`ctx.connection`) hosting unary RPC and fetch routes |
| [`src/authentication.ts`](src/authentication.ts) | `ConnectionAuthentication` ordered credential verification service |
| [`src/api-request-trust.ts`](src/api-request-trust.ts) | `assertTrustedAuthority` and DNS-rebinding / origin validation |
| [`src/http-bridge.ts`](src/http-bridge.ts) | Node `IncomingMessage` to WHATWG `Request` bridge |
| [`src/client/index.ts`](src/client/index.ts) | Client entry (`./client`): `installConnection`, `apply`, `ClientTransportHooks`, and the `ConnectionHandle` installed as `ctx.connection` |
| [`src/client/connection.ts`](src/client/connection.ts) | `ConnectionController`: generation readiness, cancellation, the reconnect loop, and the `beforeConnect` credential refresh with `ConnectionRejectedError` |
| [`src/client/socket.ts`](src/client/socket.ts) | WebSocket selection for browser, desktop, and authenticated Node carriers |
| [`src/client/rpc.ts`](src/client/rpc.ts) | Browser-side `createWebConnectionRpc` client helper |
| [`src/recovery-config.ts`](src/recovery-config.ts) | `ConnectionRecoveryConfigSchema` and finite `backoffFactor` assertion |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`client/`](../README.md) — group overview covering client connections and uploads.
- [`@game-agent/host-webserver`](../../host/webserver/README.md) — underlying HTTP server on which `/api` routes mount.
- [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.md) — Typert Remote dispatcher mounted over `ctx.connection`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/client-connection` operates strictly at the HTTP/RPC client-host transport layer and never supplies prompts or tools to models.

#### KV Cache effect

This package has zero KV Cache impact because it carries transport frames rather than model context.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Security and capacity checks impose explicit host assumptions:

- Non-loopback hostnames are rejected by `isTrustedApiRequest` unless explicitly listed in `trustedHosts`.
- Mounting fails at startup if `maxRequestBodyBytes` is smaller than the minimum required for `ctx.attachments.imageLimits.maxMessageImageBytes` base64 overhead.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
