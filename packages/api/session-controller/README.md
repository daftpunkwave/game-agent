---
description: Manages agent session lifecycle, prompt queuing, workspace opening, and remote session events.
kind: package-reference
---

# Session Controller

English | [中文](README.zh.md)

## Summary

`@game-agent/api-session-controller` mounts `SessionController` (`ctx.sessionController`), `SessionFileReferences`, and `SessionSkillCatalog` under the `session` Typert namespace, streaming lifecycle events (`added`, `removed`, `status`, `activity`, `error`) to connected clients.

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

Mount `SessionController` alongside the session runtime, agent registry, attachment/upload services, and Typert gateway to expose session RPC commands and event feeds.

```ts
import * as sessionController from '@game-agent/api-session-controller'

app.plugin(sessionController, {
  nativeOpen: false,
  listWorkSliceMs: 16,
})
```

### Key Exports and Services

- `SessionController` (`ctx.sessionController`): Exposes `resolveAgent`, `list`, `search`, `create`, `selectModel`, `modelCatalog`, `canOpenWorkspacePath`, `workspaceDesktop`, `openWorkspacePath`, `workspacePathApplications`, `rename`, `fork`, `prompt`, `attachment`, and `updateQueue`.
- `SessionFileReferences` (`ctx.sessionFileReferences`): Bridges session context to `fileReferences` queries via Typert.
- `SessionSkillCatalog` (`ctx.sessionSkillCatalog`): Exposes available skills for a session against the active agent and working directory.
- `Config`: `{ nativeOpen?: boolean; listWorkSliceMs?: number }` (defaults: `listWorkSliceMs = 16`).
- Events (`./remote-events`): `'api-session/added'`, `'api-session/removed'`, `'api-session/status'`, `'api-session/activity'`, and `'api-session/error'`.

Clients that answer forwarded approvals or questions also register the `agent` Client Context adapter. The shared `identity`, `resolve`, ownership, and composition contract is documented in the [Remote gateway reference](../remote-gateway/README.md#client-agent-context-adapter).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Source layout</summary>

Session state projections, continuation handling, queued prompt updates, and assistant stream normalization live in focused modules under [src/](src/), coordinated by [src/control.ts](src/control.ts) and [src/index.ts](src/index.ts).

Resuming a conversation uses its recorded Agent preset. Sessions created before preset selection retain the deployment's shared tool composition when resumed.

- [src/index.ts](src/index.ts): Plugin exports, dependency declarations, and service registration.
- [src/control.ts](src/control.ts): Core `SessionController` RPC handlers and remote event emission.
- [src/file-references.ts](src/file-references.ts): `SessionFileReferences` service for workspace file lookup.
- [src/skill-catalog.ts](src/skill-catalog.ts): `SessionSkillCatalog` service for session skill listing.
- [src/remote-events.ts](src/remote-events.ts): Remote event definitions and payload helpers.
- [src/types.ts](src/types.ts): Shared controller request, response, and event contracts.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [API Package Group](../README.md) — overview of controller and gateway packages.
- [API & SDK Subsystem](../../../docs/subsystems/api-and-sdk.md) — controller conventions and `./typert` / `./remote` generation.

-----

<a id="model-experience"></a>
## Model Experience

#### What the model sees

Models do not call `SessionController` directly; prompt submissions, attachments, and queue updates arrive as structured turns through the session runtime and agent loop.

#### KV Cache effect

This controller operates above the inference loop and preserves existing prompt prefix caching behavior without injecting extra system prompt text.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Requires `agentDefaultModel`, `agents`, `attachments`, `fileUploads`, `fs`, `llm`, `remoteAccess`, `sessions`, `sessionProjections`, `sessionQuery`, `typert`, `typertGateway`, and `workspaceRegistry` services to be mounted in the host container.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

See [docs/subsystems/api-and-sdk.md](../../../docs/subsystems/api-and-sdk.md) and [packages/api/README.md](../README.md) for controller conventions and generated `./typert` and `./remote` artifacts.

</details>
