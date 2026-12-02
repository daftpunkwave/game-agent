---
description: "Scoped MCP resource registry (ctx.mcpResources) and three shared model tools that list, list templates of, and read resources from configured MCP servers."
kind: "package-reference"
---

# @game-agent/mcp-resources

English | [中文](README.zh.md)

## Summary

`@game-agent/mcp-resources` registers `ctx.mcpResources`, where each MCP connection registers its resource access under its server name. While at least one server is registered in a scope, the model gets three shared tools, `list_mcp_resources`, `list_mcp_resource_templates`, and `read_mcp_resource`, plus a prompt line naming the available servers. Binary resource content is described rather than sent to the model. Mount it wherever MCP connections are mounted; with no server, it adds no tools and no prompt text.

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

Mount the service after `ctx.tools`; [`@game-agent/mcp-client`](../mcp-client/README.md) connections register into it when they are mounted in the same or a parent scope.

### When to choose it

Choose `@game-agent/mcp-resources` whenever MCP servers that expose resources may be connected. It costs nothing until a server registers, which is why the shared base composition mounts it without any server.

### Minimal configuration

```yaml
- id: mcp-resources
  name: '@game-agent/mcp-resources'
```

The service has no configuration. A connection calls `ctx.mcpResources.register(server, provider)`, where the provider implements `request()` for `resources/list`, `resources/templates/list`, and `resources/read`; [`src/index.ts`](src/index.ts) defines the interfaces.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains scoping and tool lifetime; the contract is covered in [Use this package](#use-this-package).

### Design concept

Registrations are kept per scope, and a lookup merges the caller's scope with its parents, so an agent sees servers registered for it and for the host. The first registration in a scope registers the three tools there; removing the last one removes them. A tool call resolves the named server in the caller's scope before any network operation and fails with an argument error when that server is not visible. When `ctx.systemPrompt` is present, a `mcp-resource-servers` section lists the visible server names in code-unit order. Results are rendered as JSON with each base64 `blob` replaced by a size note.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `McpResourceRuntime` (`ctx.mcpResources`), scoped registration, and the prompt section |
| [`src/tools.ts`](src/tools.ts) | The three resource tools and their schemas |
| [`src/render.ts`](src/render.ts) | Result rendering that keeps binary payloads out of model history |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/mcp/`](../README.md) — group overview of MCP connections, resources, and server management.
- [`@game-agent/mcp-client`](../mcp-client/README.md) — the connection plugin that registers resource providers.
- [`@game-agent/scope`](../../core/scope/README.md) — scoped registration used to separate agents.

-----

<a id="model-experience"></a>
## Model Experience

### `list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource`, and `mcp-resource-servers`

#### What the model sees

When a server is visible: a `## MCP resource servers` prompt line listing the server names to pass as `server`, and three tools taking `server` plus an optional `cursor` for the list tools or a `uri` for `read_mcp_resource`. Results are the protocol JSON, with binary contents replaced by `[binary resource: N base64 characters; available to programmatic callers]`.

#### Token effect

Three small tool schemas and one short prompt line while at least one server is visible; resource contents can be large.

#### KV Cache effect

Tools and the prompt line appear when the first server registers and disappear with the last one, and the server list changes when servers come and go, so those events change the request prefix.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts) and [`src/render.ts`](src/render.ts):

- Only `resources/list`, `resources/templates/list`, and `resources/read` are supported; resource subscriptions and MCP prompt templates are not.
- Binary resource contents never reach the model, only programmatic callers.
- Two servers with the same name in one scope are rejected.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
