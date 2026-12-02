---
description: "React and Slot adapters for Session Controller lists, interaction state, and per-session context."
kind: "package-reference"
---
# @game-agent/client-ui-session

English | [中文](README.zh.md)

## Summary

Use this package to expose the Session catalog and retain information through standard Slot hooks. It materializes per-`SessionBinding` hooks and props, while `SessionProvider` can inherit an outer binding or bind an explicit `SessionReference`. It owns process-local pending-interaction policy without owning Controller transport, history, or references.

Domain plugins publish requests awaiting the user through `ctx.uiSession.registerPendingInteraction(precedence)`, and `ctx.uiSession.pendingInteractions` exposes each Session's highest-precedence request read-only. The Session status table and `useSessionStatus` belong to [`@game-agent/client-ui-session-status`](../ui-session-status/README.md).

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Access Hooks](#access-hooks)
- [Sub-services](#sub-services)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

### When to use it

Mount it before any plugin that reads the active session through `ctx.uiSession` or the session hooks.

### Entry point

The browser half is `src/client/index.ts` (`./client`); its plugin declares `inject = ['sessions', 'slots', 'remoteAccess']` and is mounted by the `ui-session` row of the `@game-agent/web-app` bundle. The Client pass builds it into `lib/client.js`, which the Client module loader evaluates in the page. The package root `src/index.ts` is the Host half the profile loads by name.

```yaml
- id: ui-session
  name: '@game-agent/client-ui-session'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation map — click to expand</summary>

| File | Role |
|---|---|
| [`src/client/index.ts`](src/client/index.ts) | Plugin entry: the `uiSession` service, session selection, and access hooks |
| [`src/client/session-provider.tsx`](src/client/session-provider.tsx) | React provider that scopes components to one session |

</details>

<a id="access-hooks"></a>
## Access Hooks

The package injects the Client `remoteAccess` service and publishes Session access Hooks over its `source()`: the root `useSessionAccess(sessionId, action)` answers on one Session resource, and the Session-scope `useAccess(action)` answers on the bound Session's resource; the `global` resource's answer is a different Hook, `useRemoteAccess(action)`, so neither shadows the other. `ctx.uiSession.whenAccess(sessionId, action, callback)` is the JS counterpart of `useSessionAccess`: it keeps the callback's effects installed while the current Peer may call `action` on that Session, with the semantics of `ctx.remoteAccess.whenAccess`. The SessionMaybe-scope `useAccess(action)` returns `undefined` while no Session is bound, which callers treat as not allowed; a decision on the `global` resource reads `useRemoteAccess` instead. Snapshot semantics belong to [`@game-agent/api-remote-access`](../../api/remote-access/README.md).

<a id="sub-services"></a>
## Sub-services

`ctx.uiSession` has the type `UiSessionService`. A package that provides a sub-service `x` as the Kernel service `uiSession.x`, read as `ctx.uiSession.x`, merges the member `x` into that interface; [`@game-agent/client-ui-session-status`](../ui-session-status/README.md) provides `ctx.uiSession.sessionStatus` this way.

<a id="model-experience"></a>
## Model Experience

None, as this package adapts browser-side Session state and registers nothing model-facing.

#### KV Cache effect

None; Session selectors and Slot scopes do not assemble model requests.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Pending interactions are process-local projections** — the owning Remote waterfall must replay an outstanding request after a browser reconnect.


<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
