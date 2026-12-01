---
description: "The client package group: authenticated HTTP/RPC connection bridges and streaming file uploads."
kind: "package-group"
---

# client/ — Host Client Connections and Uploads

English | [中文](README.zh.md)

## Summary

The `client` group implements browser-to-host communication channels for **game-agent**. [`@game-agent/client-connection`](connection/README.md) provides the authenticated `/api` HTTP-to-fetch RPC bridge, DNS-rebinding trust checks, and client reconnection config, while [`@game-agent/client-file-upload`](file-upload/README.md) streams session-scoped files and images into staged attachment receipts.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Two plugins live directly under `packages/client/`:

| Package | Service Key | Role |
|---|---|---|
| [`connection/`](connection/README.md) | `ctx.connection`, `ctx['connection.authentication']` | Authenticated `/api` RPC transport bridge, `Peer` admission, trust fence, and browser reconnection tuning |
| [`file-upload/`](file-upload/README.md) | `ctx.fileUploads` | Streaming binary/image upload route (`/api/session/uploadFileBinary`) and prompt binding receipts |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`host/`](../host/README.md) — underlying HTTP webserver and authentication token plugins.
- [`api/`](../api/README.md) — Typert Remote gateway and BFF controllers riding on client connections.
- [API and SDK Subsystem](../../docs/subsystems/api-and-sdk.md) — overall API, host, and transport architecture.

<a id="dev-note"></a>
## Dev Note

None.
