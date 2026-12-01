---
description: "MCP server manager (ctx.mcpManager): a settings-driven set of mcp-client instances with live reconciliation, status, restart, probe, OAuth authorization, and Remote watch, restart, and probe methods."
kind: "package-reference"
---

# @game-agent/mcp-manager

English | [中文](README.zh.md)

## Summary

`@game-agent/mcp-manager` registers `ctx.mcpManager`, which keeps a set of [`@game-agent/mcp-client`](../mcp-client/README.md) instances in line with two sources: the volatile `servers` setting and entries other plugins register for their own lifetime. Adding, disabling, removing, or changing an entry mounts, unmounts, or rebuilds that server without restarting the host. It reports per-server status and exposes `watch`, `restart`, and `probe` as Remote methods for a management surface. Choose it when people manage MCP servers from settings rather than fixed configuration rows.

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

Mount the manager after `ctx.tools`; mount `ctx.credentials` as well when entries use `${credential:…}` templates or OAuth.

### When to choose it

Choose `@game-agent/mcp-manager` for hosts with a settings surface where operators add or edit MCP servers. For a fixed set of servers, plain `@game-agent/mcp-client` rows are simpler. No shared composition in this repository mounts the manager.

### Minimal configuration

```yaml
- id: mcp-manager
  name: '@game-agent/mcp-manager'
  inject: [credentials]
  config:
    servers:
      memory:
        transport: stdio
        command: memory-server
        args: [serve]
```

Each `servers` entry, keyed by `serverName`, takes `transport`, the stdio fields (`command`, `args`, `env`, `cwd`) or HTTP fields (`url`, `headers`, `oauth`), `enabled` (default `true`), `startupTimeoutMs` (default `30000`), `toolLoading` (default `eager`), and optional `toolCallTimeoutMs`, `closeTimeoutMs`, and `reconnect` passed to the client. [`src/index.ts`](src/index.ts) defines `McpManagedServerEntry`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains reconciliation; configuration is covered in [Use this package](#use-this-package).

### Design concept

The manager validates its own entry fields and creates one `McpClientHost`, which validates the client fields and mounts, probes, and authorizes servers. Every change to the `servers` setting or to the registered entries reconciles the live set in one queue: new enabled entries mount, removed or disabled entries unmount, and an entry whose snapshot changed is rebuilt. All instances mount under the manager's fiber, so disposing the manager disposes every instance and its tools. `probe()` connects a configured server separately to list its tools without touching the live instance, and `startAuthorization()`, `cancelAuthorization()`, and `signOut()` manage OAuth grants per entry.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `McpServerManager` (`ctx.mcpManager`), entry schema, reconciliation, and Remote methods |
| [`src/types.ts`](src/types.ts) | Server view and status types for management surfaces |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/mcp/`](../README.md) — group overview of MCP connections, resources, and server management.
- [`@game-agent/mcp-client`](../mcp-client/README.md) — the client each managed entry becomes.
- [`@game-agent/settings`](../../settings/settings/README.md) — settings interface that edits the volatile `servers` field.
- [`@game-agent/credentials`](../../credentials/credentials/README.md) — credential references used by templates and OAuth grants.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the [`@game-agent/mcp-client`](../mcp-client/README.md) instances it mounts; the manager adds no prompt text or tools of its own.

#### KV Cache effect

Mounting, unmounting, or rebuilding a managed server changes the registered MCP tools and server instructions, and with them the request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts):

- An entry whose cleanup failed blocks its replacement until the host restarts.
- A plugin-registered entry and a configured entry cannot share a `serverName`.
- Server management needs a client that calls the Remote methods; this repository ships no such surface.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
