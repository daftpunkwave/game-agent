---
description: "Remote BFF assembly forwarding application-selected host events (API_REMOTE_FORWARDED_EVENTS) to clients through ctx.typertGateway."
kind: "package-reference"
---

# @game-agent/api-remotes

English | [中文](README.zh.md)

## Summary

`@game-agent/api-remotes` mounts the host-side remote event forwarding assembly (`inject = ['typertGateway']`). Keeping one authoritative allowlist (`API_REMOTE_FORWARDED_EVENTS` in `src/remote-events.ts`) shared identically between host forwarding and client-side `ctx.remote.$on` typing (`./types`), it subscribes to selected kernel events cleanly and pushes allowed payloads over `ctx.typertGateway`.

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

Mount `@game-agent/api-remotes` in web or UI host profiles alongside `@game-agent/api-remote-gateway` when browser clients subscribe to host lifecycle notifications through `ctx.remote.$on`. To add a newly forwarded event, update `API_REMOTE_FORWARDED_EVENTS` cleanly once.

### Minimal configuration

`@game-agent/api-remotes` exports `inject`, `apply`, and `API_REMOTE_FORWARDED_EVENTS` in [`src/index.ts`](src/index.ts) with no configurable schema fields (`config: {}`):

```ts
import * as apiRemotes from '@game-agent/api-remotes'

ctx.plugin(apiRemotes)
```

See [`src/remote-events.ts`](src/remote-events.ts) for the exact forwarded event allowlist and [`src/types.ts`](src/types.ts) for `ApiRemoteForwardedEvent` (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Rather than duplicating allowed event names across host forwarding loops and frontend subscriptions, `src/remote-events.ts` holds the single source list `API_REMOTE_FORWARDED_EVENTS`, while `src/types.ts` stays type-only so browser bundles infer `ctx.remote.$on` event keys without dragging host runtime imports into client builds.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin `apply` (`inject = ['typertGateway']`) subscribing and pushing selected host events |
| [`src/remote-events.ts`](src/remote-events.ts) | Single authoritative `API_REMOTE_FORWARDED_EVENTS` allowlist |
| [`src/types.ts`](src/types.ts) | Client-safe `ApiRemoteForwardedEvent` key type (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`api/`](../README.md) — group overview of Remote gateway and domain controllers.
- [`@game-agent/api-remote-gateway`](../remote-gateway/README.md) — gateway dispatching forwarded event frames to connected peers.
- [`@game-agent/api-session-controller`](../session-controller/README.md) — primary source of `api-session/*` forwarded notifications.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/api-remotes` forwards host notifications strictly to connected Remote UI clients without entering model prompts or tools.

#### KV Cache effect

This plugin pushes out-of-band UI event frames only and leaves LLM prefixes and KV Cache untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Event forwarding operates strictly on an explicit compile-time allowlist:

- Kernel events omitted from `API_REMOTE_FORWARDED_EVENTS` are never forwarded automatically to Remote clients.
- Requires `ctx.typertGateway` (`@game-agent/api-remote-gateway`) to be mounted in the host context.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
