---
description: "MCP client bridge plugin: connects one stdio or Streamable HTTP MCP server per instance and registers its tools on ctx.tools as mcp__<server>__<tool>, with reconnects, credential templates, OAuth, and on-demand tool loading."
kind: "package-reference"
---

# @game-agent/mcp-client

English | [中文](README.zh.md)

## Summary

`@game-agent/mcp-client` connects one external Model Context Protocol (MCP) server per plugin instance, over a child process (stdio) or Streamable HTTP, and registers the server's tools on `ctx.tools` as `mcp__<serverName>__<tool>`. Calls go through the shared tool execution pipeline like any native tool. The server's instructions join the system prompt as literal text, and its resources are offered through `ctx.mcpResources` when that service is mounted. No server is connected by default; lost connections reconnect with backoff, and a slow or failing server can delay startup or fail calls.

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

Add one `@game-agent/mcp-client` row per server, after `ctx.tools`; mount [`@game-agent/mcp-resources`](../mcp-resources/README.md) as well when servers expose resources.

### When to choose it

Choose `@game-agent/mcp-client` to give agents tools from an MCP server that is not a game, such as a memory or knowledge server. To let settings add, remove, and restart servers at run time, mount [`@game-agent/mcp-manager`](../mcp-manager/README.md) instead of fixed rows. Games are reached through `@game-agent/transport-mcp`, not through this package.

### Minimal configuration

```yaml
- id: memory
  name: '@game-agent/mcp-client'
  config:
    serverName: memory
    transport: stdio
    command: memory-server
    args: [serve]
```

| Field | Transport | Default | Description |
|---|---|---|---|
| `serverName` | both | required | Namespace in tool names; `[A-Za-z0-9_-]{1,32}`, unique per scope |
| `transport` | both | required | `stdio` or `streamable-http` |
| `command`, `args`, `env`, `cwd` | `stdio` | `[]`, `{}`, `''` | Program and arguments run without a shell; `env` is merged over a scrubbed parent environment |
| `url`, `headers`, `oauth` | `streamable-http` | `{}` | Endpoint, extra headers, and an optional OAuth identity |
| `toolCallTimeoutMs` | both | `60000` | Timeout of one tool call or resource request |
| `startupTimeoutMs` | both | none | Budget for one connection attempt plus the initial tool listing |
| `closeTimeoutMs` | both | `5000` | Budget for closing the transport |
| `failOnStartupError` | both | `false` | Fail plugin load when the first connection fails |
| `expandTemplates` | both | `false` | Resolve `${credential:…}` in transport strings and redact the values in diagnostics |
| `maxInstructionBytes` | both | `32768` | Largest server instructions accepted |
| `reconnect` | both | enabled, `500` to `30000` ms, `10` attempts | Backoff after a lost connection |
| `toolLoading` | both | `eager` | `on-demand` lists the tools in the prompt and lets each agent load the ones it needs |
| `catalogDescriptionMaxLength` | both | `160` | Characters per tool summary in the on-demand catalog |

[`src/index.ts`](src/index.ts) and [`src/config.ts`](src/config.ts) are the authoritative definitions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains connections and tool registration; configuration is covered in [Use this package](#use-this-package).

### Design concept

`apply()` reserves `serverName` in its scope, starts a connection generation, and waits for the first tool listing before activation completes. Each tool becomes a `ToolDefinition` whose execution calls `client.callTool()` with the raw tool name, the call's abort signal, and the timeout; the definition is registered with `ctx.tools.register`, so permission policy, approval, and the post-execute steps apply as for native tools. Names that break the 64-character `[A-Za-z0-9_-]` limit are normalized and suffixed with a hash of the server and tool identity. When the server's tool list changes, the old generation is unregistered and the new one registered as a whole. While a lost connection reconnects with backoff, its tools stay registered and calls fail with `MCP_SERVER_UNAVAILABLE`; after `maxAttempts` failed attempts the tools are unregistered and reconnection stops. `McpClientHost` lets a managing plugin validate, mount, probe, and authorize servers.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry, `Config`, namespace reservation, and startup |
| [`src/connection.ts`](src/connection.ts) | Connection supervisor, reconnect policy, and server instructions |
| [`src/generation.ts`](src/generation.ts) | One connection generation and its cancellation |
| [`src/deadline.ts`](src/deadline.ts) | Startup and close deadlines |
| [`src/tools.ts`](src/tools.ts) | Tool discovery, public names, tool definitions, and result checks |
| [`src/tool-loading.ts`](src/tool-loading.ts) | On-demand tool catalog and per-agent loading |
| [`src/server-context.ts`](src/server-context.ts) | Server instructions in the system prompt and resource registration |
| [`src/transport.ts`](src/transport.ts) | stdio and Streamable HTTP transports |
| [`src/credentials.ts`](src/credentials.ts), [`src/templates.ts`](src/templates.ts) | `${credential:…}` templates and redaction |
| [`src/oauth.ts`](src/oauth.ts), [`src/oauth-credentials.ts`](src/oauth-credentials.ts), [`src/oauth-options.ts`](src/oauth-options.ts) | OAuth authorization and stored grants |
| [`src/host.ts`](src/host.ts) | `McpClientHost` for managing plugins |
| [`src/probe.ts`](src/probe.ts) | One-shot connection probe that lists tool names |
| [`src/status.ts`](src/status.ts), [`src/diagnostic.ts`](src/diagnostic.ts) | Connection status cells and error codes |
| [`src/types.ts`](src/types.ts) | Public status and result types |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/mcp/`](../README.md) — group overview of MCP connections, resources, and server management.
- [`@game-agent/mcp-resources`](../mcp-resources/README.md) — shared resource tools that connections register into.
- [`@game-agent/mcp-manager`](../mcp-manager/README.md) — settings-driven set of these clients.
- [`@game-agent/tools`](../../core/tools/README.md) — the execution pipeline every MCP tool call runs through.
- [`@game-agent/transport-mcp`](../../transport/transport-mcp/README.md) — MCP access to games as a transport adapter.

-----

<a id="model-experience"></a>
## Model Experience

### MCP tools and server instructions

#### What the model sees

Each server tool as `mcp__<serverName>__<tool>` with the server's description and input schema, or, with `toolLoading: on-demand`, a prompt catalog of tool summaries from which the agent loads tools. The server's instructions, when it sends any, appear in the system prompt under `### MCP server: <serverName>` as literal text.

#### Token effect

One schema per server tool in every request while connected, or the shorter catalog with on-demand loading; server instructions add up to `maxInstructionBytes`.

#### KV Cache effect

Tool schemas and instructions change whenever a server connects, disconnects, or changes its tool list, and each such change alters the request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts), [`src/connection.ts`](src/connection.ts), and [`src/server-context.ts`](src/server-context.ts):

- Server instructions enter the system prompt as written, without an untrusted-data label; only connect servers whose instructions you accept as agent guidance.
- MCP prompt templates and resource subscriptions are not supported.
- One plugin instance connects one server; several servers need several rows or the manager.
- After `maxAttempts` failed reconnects the tools stay unregistered until the plugin is reloaded or the host restarts.
- The end-to-end suite [`tests/mcp-client.e2e.ts`](tests/mcp-client.e2e.ts) also runs against the `@modelcontextprotocol/server-everything` and `server-filesystem` reference servers, which are not workspace dependencies; its header explains how to install them and set `GAME_AGENT_MCP_REFERENCE_BIN`, and without them those two suites are skipped.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
