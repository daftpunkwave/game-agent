---
description: "The workspace package group: durable workspace entity registry (ctx.workspaceRegistry), canonical path membership, and session archive/pin lifecycle."
kind: "package-group"
---

# workspace/ — Workspace Entity Registry

English | [中文](README.zh.md)

## Summary

The `workspace` group owns durable workspace entities and session grouping over `@game-agent/storage-domain` and `@game-agent/session-persistence`. Its single package (`@game-agent/workspace`) registers `ctx.workspaceRegistry` (`WorkspaceRegistry`) to map canonical directory paths (`fs.realpath`) to stable UUID-identified workspaces, enforce header-validated session membership, maintain manual registry/session display orders, and coordinate registry-global pinning and session archiving via `workspace/session-*` kernel events.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Mount `@game-agent/workspace` alongside `storageDomain` and `sessionPersistence` to manage workspace records and session membership:

| Package | Entry / `ctx` key | Role |
|---|---|---|
| [`workspace/`](workspace/README.md) | `ctx.workspaceRegistry` (`WorkspaceRegistry`) | Durable `workspace` domain store, canonical-path workspace entities, pin/archive state, and `workspace/session-*` hooks |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — host execution primitives, workspace identity, and runtime services.
- [`@game-agent/storage-domain`](../storage/storage-domain/README.md) — schema-validated KV domain engine (`ctx.storageDomain`) backing `WorkspaceRegistry`.
- [`@game-agent/session-persistence`](../session/session-persistence/README.md) — stored session headers read during startup bootstrap and membership checks.
- [`@game-agent/api-workspace-controller`](../api/workspace-controller/README.md) — Typert Remote controller exposing workspace operations to clients.

<a id="dev-note"></a>
## Dev Note

None.
