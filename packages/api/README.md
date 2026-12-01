---
description: "The api package group: Typert Remote gateway, method-level access control, forwarded events, and BFF controllers."
kind: "package-group"
---

# api/ — Remote Gateway and Domain Controllers

English | [中文](README.zh.md)

## Summary

The `api` group implements **game-agent**'s backend-for-frontend (BFF) Remote control plane. [`@game-agent/api-remote-gateway`](remote-gateway/README.md) dispatches Typert RPC calls and multiplexed WebSocket streams over `ctx.connection`; [`@game-agent/api-remote-access`](remote-access/README.md) enforces method-level non-owner access policies; [`@game-agent/api-remotes`](remotes/README.md) assembles forwarded host events; and domain controllers (`job-controller`, `session-controller`, `settings-controller`, `terminal-controller`, `workspace-controller`, `workspace-files`) serve typed client views and commands cleanly.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Nine plugins live directly under `packages/api/`:

| Package | Service Key | Role |
|---|---|---|
| [`remote-gateway/`](remote-gateway/README.md) | `ctx.typertGateway`; `ctx.remote` on clients | Live Typert RPC dispatcher, WebSocket stream mux, and remote event endpoint; its `./client` entry installs `ctx.remote` in a browser or Node client |
| [`remote-access/`](remote-access/README.md) | `ctx.remoteAccess` | Non-owner method-level access control (`decide`, `allows`) and access snapshots |
| [`remotes/`](remotes/README.md) | — | BFF allowlist (`API_REMOTE_FORWARDED_EVENTS`) forwarding host events onto the gateway |
| [`job-controller/`](job-controller/README.md) | `ctx.jobController` | `job` Remote namespace streaming job rosters, bounded output, and kills |
| [`session-controller/`](session-controller/README.md) | `ctx.sessionController` | `session` Remote owner for cold reads, commands, streams, skills, and file references |
| [`settings-controller/`](settings-controller/README.md) | `ctx.settingsController`, `ctx.credentialsController` | `settings` and `credentials` Remote namespaces for redacted config edits |
| [`terminal-controller/`](terminal-controller/README.md) | `ctx.terminalController` | `terminal` Remote namespace for shell discovery, screen recovery, and interactive PTYs |
| [`workspace-controller/`](workspace-controller/README.md) | `ctx.workspaceController`, `ctx.directoryPickerController` | `workspace` Remote commands, reconnect-safe state feed, and directory picking |
| [`workspace-files/`](workspace-files/README.md) | `ctx.workspaceFiles` | `workspaceFiles` Remote namespace for bounded file reads, listings, search, and watches |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`typert/`](../typert/README.md) — build-time type reflection and Remote descriptor protocol.
- [`client/`](../client/README.md) — authenticated `/api` HTTP transport carrier (`ctx.connection`).
- [API and SDK Subsystem](../../docs/subsystems/api-and-sdk.md) — Remote controllers, Typert RPC, and host integration overview.

<a id="dev-note"></a>
## Dev Note

None.
