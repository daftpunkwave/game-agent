---
description: "Host method-level access control service (ctx.remoteAccess) gating non-owner Peer RPCs, streams, and list projections."
kind: "package-reference"
---

# @game-agent/api-remote-access

English | [中文](README.zh.md)

## Summary

`@game-agent/api-remote-access` provides `RemoteAccessService` (`ctx.remoteAccess`), enforcing method-level authorization and per-`Peer` access snapshots for non-owner callers across `@game-agent/api-remote-gateway` and Remote controllers. The gateway consults `decide()` before dispatching non-owner calls or forwarding events, controllers filter lists via `allows()`, and HTML boots share `REMOTE_ACCESS_SNAPSHOT_KEY` (`snapshot.ts`) cleanly.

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

Mount `@game-agent/api-remote-access` (injected by `@game-agent/api-remote-gateway`) whenever hosting Remote controllers accessed by browser peers, non-owner operators, or shareable links needing fine-grained action/role policies (`RemoteAccessPolicy`).

### Minimal configuration

`@game-agent/api-remote-access` exports `RemoteAccessService`, `RemoteAccessBaseline`, `REMOTE_ACCESS_SNAPSHOT_KEY`, and Typert remote snapshot helpers (`./typert`, `./remote`) with no required config (`config: {}`):

```ts
import RemoteAccessService from '@game-agent/api-remote-access'

ctx.plugin(RemoteAccessService)
```

See [`src/index.ts`](src/index.ts) for `decide`, `allows`, `snapshotFor`, `touch`, and `invalidate`, and [`src/types.ts`](src/types.ts) for `RemoteAccessPolicy` (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Centralizing policy bindings (`RemoteAccessBinding`, `RemoteAccessRole`, `RemoteAccessCondition`) on `ctx.remoteAccess` separates business logic in domain controllers from permission enforcement at the gateway boundary. When access rules mutate, `touch()` / `changed()` / `invalidate()` notify subscribed UI peers and update `snapshotFor(peer)` cleanly.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `RemoteAccessService` (`ctx.remoteAccess`), `RemoteAccessBaseline`, policy evaluation (`decide`, `allows`) |
| [`src/snapshot.ts`](src/snapshot.ts) | `REMOTE_ACCESS_SNAPSHOT_KEY` index bootstrap global constant |
| [`src/types.ts`](src/types.ts) | Client-safe `RemoteAccessPolicy`, `RemoteAccessRequest`, `RemoteAccessGrant`, `RemoteAccessFrame` (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`api/`](../README.md) — group overview of Remote controllers and gateway services.
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.md) — calls `ctx.remoteAccess.decide()` before invoking methods or streaming events.
- [`@game-agent/client-connection`](../../client/connection/README.md) — establishes authenticated `Peer` identities (`invocation.peer`).

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/api-remote-access` authorizes Remote RPC methods and UI snapshots for host peers without touching LLM prompts or tools.

#### KV Cache effect

This service enforces RPC access control only and introduces zero model prompt or KV Cache changes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Access evaluation scopes strictly to Remote gateway and controller checks:

- Gating requires controllers and gateway routes to consult `ctx.remoteAccess` (`decide()` / `allows()`); raw HTTP routes outside `typertGateway` use `@game-agent/host-webserver` auth directly.
- Non-owner denials emit `RemoteAccessDeniedDetails` over the Remote protocol and do not expose internal host state.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
