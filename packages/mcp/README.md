---
description: "The mcp package group: the MCP client bridge that registers MCP server tools, the shared MCP resource tools, and the settings-driven MCP server manager under packages/mcp/."
kind: "package-group"
---

# mcp/ — MCP Servers as Agent Tools

English | [中文](README.zh.md)

## Summary

The `mcp` package group lets agents use tools and resources from Model Context Protocol (MCP) servers that are not games. `@game-agent/mcp-client` connects one server per instance and registers its tools on the shared tool registry, `@game-agent/mcp-resources` offers server resources through three shared tools, and `@game-agent/mcp-manager` keeps a settings-driven set of clients. MCP tools run through the same tool execution pipeline as native tools. Games use `@game-agent/transport-mcp` instead; these are the only packages besides it that import the MCP SDK.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The three packages split per-server connections, shared resource access, and run-time server management.

| Package | Service / Plugin | Role |
|---|---|---|
| [`mcp-client/`](mcp-client/README.md) | `mcp-client` | One MCP server per instance, with tools registered as `mcp__<server>__<tool>` |
| [`mcp-resources/`](mcp-resources/README.md) | `ctx.mcpResources` (`McpResourceRuntime`) | Scoped resource registry and the shared resource tools |
| [`mcp-manager/`](mcp-manager/README.md) | `ctx.mcpManager` (`McpServerManager`) | Settings-driven client set with status, restart, probe, and OAuth |

<a id="related-documentation"></a>
## Related documentation

- [`@game-agent/tools`](../core/tools/README.md) — tool registry and execution pipeline that MCP tools run through.
- [`@game-agent/transport-mcp`](../transport/transport-mcp/README.md) — MCP access to games through the transport adapter.
- [`@game-agent/system-prompt`](../core/system-prompt/README.md) — section registry that carries server instructions and resource server names.

<a id="dev-note"></a>
## Dev Note

None.
