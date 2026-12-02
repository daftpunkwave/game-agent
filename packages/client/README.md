---
description: "The client package group: host and client halves of the authenticated RPC connection, synced configuration types, client stores, and streaming file uploads."
kind: "package-group"
---

# client/ — Client Connections, Stores, and Uploads

English | [中文](README.zh.md)

## Summary

The `client` group implements the channel between clients and a **game-agent** host. [`@game-agent/client-connection`](connection/README.md) provides the authenticated `/api` RPC bridge and DNS-rebinding trust checks on the host and, through its `./client` entry, the HTTP and WebSocket carrier with a reconnect loop for a browser or Node client. [`@game-agent/client-file-upload`](file-upload/README.md) streams session-scoped files and images into staged attachment receipts. [`@game-agent/client-config`](config/README.md) and [`@game-agent/client-store`](store/README.md) supply the synced configuration types and the observable store engine that client code builds on.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Five packages live directly under `packages/client/`; `store/` and `attach/` are libraries and the others are plugins:

| Package | Service Key | Role |
|---|---|---|
| [`attach/`](attach/README.md) | None (`game-agent-attach` command) | Terminal client of a running host: follows a session, sends messages, answers approvals and questions |
| [`config/`](config/README.md) | `ctx.config` (declared only) | Types of plugin configuration synced from the host to clients; both faces register nothing |
| [`connection/`](connection/README.md) | `ctx.connection`, `ctx['connection.authentication']` | Authenticated `/api` RPC transport bridge, `Peer` admission, trust fence, and browser reconnection tuning; the `./client` entry installs the client carrier |
| [`file-upload/`](file-upload/README.md) | `ctx.fileUploads` | Streaming binary/image upload route (`/api/session/uploadFileBinary`) and prompt binding receipts |
| [`store/`](store/README.md) | None | Observable snapshot and store contracts and the Zustand/Immer store engine |

Client code here runs in a browser (`gameAgent.client.platform: "web"`, loaded through a `./client` entry) or under Node.js (`"node"`). A Node-hosted Client package, such as the terminal client [`attach/`](attach/README.md), ships its commands as `bin` entries; the CLI and other host code run them as child processes and never import them. [`packages/AGENTS.md`](../AGENTS.md) lists the rules, and `pnpm check:boundaries` enforces them.

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`host/`](../host/README.md) — underlying HTTP webserver and authentication token plugins.
- [`api/`](../api/README.md) — Typert Remote gateway and BFF controllers riding on client connections.
- [API and SDK Subsystem](../../docs/subsystems/api-and-sdk.md) — overall API, host, and transport architecture.

<a id="dev-note"></a>
## Dev Note

None.
