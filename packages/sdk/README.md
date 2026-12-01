---
description: "The sdk package group: shared newline-delimited JSON-RPC stdio wire protocol (sdk-protocol) and out-of-process JSON-RPC runtime server plugin (sdk-jsonrpc-server)."
kind: "package-group"
---

# sdk/ — Out-of-Process SDK Protocol and Server

English | [中文](README.zh.md)

## Summary

The `sdk/` group exposes **game-agent** over newline-delimited JSON-RPC 2.0 on stdio for out-of-process TypeScript and Python SDK clients. `@game-agent/sdk-protocol` defines the stream line transport and typed request, response, and notification payloads (`game-agent-sdk-runtime`), while `@game-agent/sdk-jsonrpc-server` mounts as a Kernel plugin to drive sessions, native commands, approvals, user questions, and clean shutdown. Choose this group when embedding **game-agent** as a subprocess runtime. Production wiring reserves `process.stdout` for protocol frames, so profiles must omit stdout loggers.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Two packages divide the shared wire contract from the server-side Kernel plugin:

| Package | Role | Key Exports |
|---|---|---|
| [`protocol/`](protocol/README.md) | Shared stdio JSON-RPC line transport and named wire types (`package-library`) | `JsonRpcLineTransport`, `JsonRpcResponseError`, `RigSdkRequestMap`, `RigSdkNotificationMap` |
| [`server/`](server/README.md) | Kernel plugin serving `initialize`, `session/*`, `shutdown`, and host callbacks (`package-reference`) | `name`, `inject`, `Config`, `apply`, `RigSdkJsonRpcServer` |

<a id="related-documentation"></a>
## Related documentation

- [API, SDK, Host, Boot, and Bundles](../../docs/subsystems/api-and-sdk.md) — overviews the SDK stdio protocol beside Typert RPC, BFF controllers, and profile bundles.
- [Core Subsystem](../../docs/subsystems/core.md) — covers `ctx.agents` and `ctx.sessions` driven by the SDK server.

<a id="dev-note"></a>
## Dev Note

None.
