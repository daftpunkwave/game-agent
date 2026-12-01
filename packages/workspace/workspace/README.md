---
description: "Workspace entity registry (ctx.workspaceRegistry) managing durable canonical-path workspaces, header-validated session membership, ordering, pinning, and archiving."
kind: "package-reference"
---

# @game-agent/workspace

English | [中文](README.zh.md)

## Summary

`@game-agent/workspace` registers `ctx.workspaceRegistry` (`WorkspaceRegistry`) over `@game-agent/storage-domain` and `@game-agent/session-persistence` to organize sessions under canonical directory workspaces (`fs.realpath`). On startup, it recovers pending mutations, optionally bootstraps historical sessions by canonical `cwd`, and exposes serialized operations to create, list, reorder, delete, and resolve workspaces, attach/detach/reorder sessions, and pin or archive sessions globally. Creation requires existing fully qualified directories, and deleting a workspace preserves its disk directory and session logs.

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

Mount `WorkspaceRegistry` after `@game-agent/storage-domain` and `@game-agent/session-persistence` are present, and import `@game-agent/workspace/types` when browser or RPC clients only need `Workspace`, `WorkspaceId`, `SessionActivity`, or Typert resource declarations.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/workspace` for durable UI/API workspace grouping, manual workspace/session ordering, and session archive/pin state across restarts. For per-turn session working-directory path confinement and tool path resolution, use [`@game-agent/working-directory`](../../session/working-directory/README.md) instead.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml` (or `ctx.plugin(WorkspaceRegistry)`); [`src/index.ts`](src/index.ts) declares `static inject = ['storageDomain', 'sessionPersistence']` and has no `Config` fields:

```yaml
- id: workspace
  name: '@game-agent/workspace'
```

Core registry and event surface:

- `ctx.workspaceRegistry`: `create(path, title?)`, `initializeDefault(resolveDirectory)`, `get(id)`, `list()`, `delete(id)`, `insertBefore(id, beforeId?)`, `resolveByPath(path)`, `archiveSession(sessionId, options?)`, `unarchiveSession(sessionId)`, `pinSession(sessionId)`, `unpinSession(sessionId)`, `archivedSessionIds`, `pinnedSessionIds`.
- `Workspace` entity: `setTitle(title)`, `attachSession(sessionId)`, `insertSessionBefore(sessionId, beforeSessionId?)`, `detachSession(sessionId)`, `getSessionHeaders()`, `status()` (`'ok' | 'missing-dir'`).
- Kernel events: `'workspace/session-activity'` (`waterfall`), `'workspace/session-stop'` (`parallel`), `'workspace/session-archived'` (`parallel`), and `'workspace/session-unarchiving'` (`parallel`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/spec.ts`, `workspaceDomainSpec` declares the `workspace` domain (`version: 2`) with a `workspaces` `KvTable` and a `WorkspaceDomainState` singleton holding `initialized`, `defaultWorkspaceId`, `workspaceIds`, `archivedSessionIds`, `pinnedSessionIds`, and `pendingMutation`. In `src/index.ts`, `WorkspaceRegistry` serializes mutations via `operationTail`, recovers interrupted `create`/`delete` `pendingMutation` markers before reads or writes, canonicalizes paths with `realpathNormalize` in `src/paths.ts` (rejecting relative paths before `realpath`), and builds an in-memory `WorkspaceEntity` cache plus canonical-`cwd` header index. In `src/entity.ts`, `WorkspaceEntity.mutate` updates records inside `table.update`, prunes invalid session candidates (while preserving fully qualified `ENOENT` directories), stamps `updatedAt`, and swaps the local snapshot only after durability succeeds.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkspaceRegistry` service (`ctx.workspaceRegistry`), bootstrap, archive/pin APIs, and `workspace/session-*` events |
| [`src/entity.ts`](src/entity.ts) | Package-private `WorkspaceEntity` implementation and `WorkspaceMoveInvalidError` |
| [`src/paths.ts`](src/paths.ts) | `fullyQualifiedWorkspacePath`, `defaultWorkspaceTitle`, and `realpathNormalize` |
| [`src/spec.ts`](src/spec.ts) | Zod schemas (`workspaceRecord`, `workspaceDomainState`) and `workspaceDomainSpec` (`version: 2`) |
| [`src/types.ts`](src/types.ts) | Kernel-free `./types` entry (`Workspace`, `WorkspaceId`, `SessionActivityKindMap`, Typert resource/error maps) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/storage-domain`](../../storage/storage-domain/README.md) — `ctx.storageDomain` KV domain engine used to persist `workspaceDomainSpec`.
- [`@game-agent/session-persistence`](../../session/session-persistence/README.md) — provides stored session headers indexed at startup and attach time.
- [`@game-agent/agent`](../../core/agent/README.md) — installs the `turn` family listener on `workspace/session-activity`.
- [`@game-agent/api-workspace-controller`](../../api/workspace-controller/README.md) — exposes workspace CRUD, ordering, pinning, and archiving over Typert RPC.

-----

<a id="model-experience"></a>
## Model Experience

None, as `WorkspaceRegistry` manages durable workspace grouping, display order, pinning, and archive state outside model prompts, tools, and `session.surface`.

#### KV Cache effect

Workspace, pin, and archive writes never alter `session.surface`, system prompts, or request headers, so KV Cache state is unaffected (unless `archiveSession(..., { stopActivity: true })` cancels an active turn).

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/entity.ts`](src/entity.ts), and [`src/paths.ts`](src/paths.ts):

- `WorkspaceRegistry` requires both `storageDomain` and `sessionPersistence` to mount, and `initializeDefault` throws if the optional `ctx.sessions` store is unavailable.
- `create` and `resolveByPath` reject relative paths, missing directories (`ENOENT`), and non-directory paths because `realpathNormalize` enforces existing fully qualified directories.
- Deleting a workspace removes only its registry record and order entry, leaving directories and persisted session logs on disk.
- `archiveSession` with `{ stopActivity: true }` dispatches `workspace/session-stop` without awaiting running turns, jobs, or schedules to settle, and logs provider rejections without rolling back the archive state.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
