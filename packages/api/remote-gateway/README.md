---
description: "Typert Remote Host dispatcher (ctx.typertGateway) bridging ctx.connection unary RPCs and multiplexed WebSocket Remote streams."
kind: "package-reference"
---

# @game-agent/api-remote-gateway

English | [中文](README.zh.md)

## Summary

`@game-agent/api-remote-gateway` implements `TypertGatewayService` (`ctx.typertGateway`, `inject = ['typert', 'remoteAccess']`), bridging registered Typert Remote services (`@game-agent/typert-registry`) to clients over `@game-agent/client-connection` and multiplexed WebSocket streams (`src/stream-server.ts`). Before dispatching non-owner calls or forwarding host events (`REMOTE_EVENT_STREAM_ENDPOINT`), it extracts target resources (`access.ts`) cleanly and enforces `ctx.remoteAccess.decide()`.

## Table of Contents

- [Use this package](#use-this-package)
- [Client agent Context adapter](#client-agent-context-adapter)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to choose it

Mount `@game-agent/api-remote-gateway` whenever exposing Typert `@Remote` controllers over `/api` unary RPC and multiplexed WebSocket streams (`REMOTE_STREAM_MUX_PATH`). Domain BFF assemblies such as `@game-agent/api-remotes` push forwarded events onto `ctx.typertGateway`.

The `./client` entry is the client half for a browser page or Node client (`inject = ['typert', 'connection']`): its `apply` installs `ctx.remote`, and `ctx.remote.$mount` projects the generated `./remote` contribution of a package onto `ctx.remote.<namespace>`. Unary methods go over HTTP through `ctx.connection`; stream methods share one multiplexed WebSocket with reconnect and uplink frames. A refused upgrade fails with `RemoteStreamCarrierError`, whose `status` holds the HTTP status when the socket implementation reports one (Node `ws` does, browsers do not), so a Node client can tell a rejected credential (`401`) from an unreachable Host. With `interactions: 'answer'` the client also receives forwarded host events (`$on`) and answers them; with `interactions: 'none'` it only makes calls and opens generated streams.

<a id="client-agent-context-adapter"></a>
### Client agent Context adapter

Forwarded events that carry an `agentId` use the Client Context adapter registered under `agent`.

`identity(ctx)` maps a local Client Context to the Host identity for client-to-host Remote calls. `resolve(id)` maps a forwarded Host request to the local Context that serves that identity; return `undefined` to answer `next` and leave the request to another answering client or the Host. A resolved Context participates in first-come-first-served delivery.

When the Context has scoped ownership, return a Typert-owned Context value so the gateway releases it after the forwarded event answer settles.

Typert allows one client adapter per key in one process. A Client serving multiple sessions or sources composes routing in that adapter, then disposes the registration when it no longer serves those Contexts.

### Minimal configuration

`@game-agent/api-remote-gateway` provides WebSocket ping and byte backpressure defaults (`websocketHeartbeatIntervalMs`, `streamInboxBytes`, `streamOutboxBytes`, etc.) in [`src/index.ts`](src/index.ts):

```yaml
- id: api-remote-gateway
  name: '@game-agent/api-remote-gateway'
  config:
    websocketHeartbeatIntervalMs: 2000
    streamInboxBytes: 262144
```

| Field | Default | Purpose |
|---|---|---|
| `websocketHeartbeatIntervalMs` | `2000` | WebSocket ping interval in milliseconds (`1..2147483647`) |
| `streamInboxBytes` | `262144` | Buffered uplink bytes allowed per logical stream before failing with `gateway/uplink-overflow` |
| `streamOutboxBytes` | `DEFAULT_STREAM_OUTBOX_BYTES` | Downlink WebSocket byte buffer budget per logical stream |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

`TypertGatewayService` intercepts `/api` RPC endpoints claimed in `ctx.typert`, validates arguments against generated schemas before resolving live objects, determines touched resource identities (`callResources`, `eventResources` in `access.ts`), checks `ctx.remoteAccess.decide()`, and dispatches unary responses or long-lived duplex/downlink streams across `RemoteStreamMuxServer` (`stream-server.ts`, `ws`). `./stream-protocol` and `./types` export wire frames cleanly without host dependencies.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TypertGatewayService` (`ctx.typertGateway`), `Config`, RPC interception, `invoke`/`stream`/event dispatch |
| [`src/access.ts`](src/access.ts) | `callResources` and `eventResources` resource-ID extraction from validated arguments |
| [`src/stream-server.ts`](src/stream-server.ts) | `RemoteStreamMuxServer` WebSocket multiplexer managing stream flow windows |
| [`src/stream-protocol.ts`](src/stream-protocol.ts) | Wire frame codecs (`REMOTE_STREAM_MUX_PATH`, `./stream-protocol`) |
| [`src/remote-error-codes.ts`](src/remote-error-codes.ts) | Shared gateway fault codes merged into Remote errors |
| [`src/types.ts`](src/types.ts) | Carrier-independent `TypertGateway` request, frame, and error types (`./types`) |
| [`src/client/index.ts`](src/client/index.ts) | Client entry (`./client`): `ctx.remote`, `$mount`, `$on`, `$stream`, and `$host` |
| [`src/client/stream-client.ts`](src/client/stream-client.ts) | `RemoteStreamMuxClient`: the client side of the multiplexed stream WebSocket; `RemoteStreamCarrierError` and `upgradeRefusalStatus` |
| [`src/client/remote-stream.ts`](src/client/remote-stream.ts), [`src/client/journal-stream.ts`](src/client/journal-stream.ts), [`src/client/snapshot-stream.ts`](src/client/snapshot-stream.ts) | Reconnecting logical stream, journal stream, and snapshot stream helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`api/`](../README.md) — group overview of Remote gateway and BFF controllers.
- [`@game-agent/api-remote-access`](../remote-access/README.md) — access control policy consulted on non-owner RPCs and events.
- [`@game-agent/typert-registry`](../../typert/registry/README.md) — runtime metadata registry dispatched by `TypertGatewayService`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/api-remote-gateway` routes client RPC calls and WebSocket stream frames without entering LLM prompts or tool catalogs.

#### KV Cache effect

This transport dispatcher sits entirely outside model prompt assembly and has zero KV Cache impact.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Gateway backpressure and transport composition obey explicit protocol limits:

- Exceeding `streamInboxBytes` (default `262144`) terminates the logical uplink stream with `gateway/uplink-overflow`.
- Requires `typert`, `remoteAccess`, and `@game-agent/client-connection` (`ctx.connection`) for RPC/WebSocket transport binding.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
