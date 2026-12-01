---
description: "Tool registry and execution pipeline plugin (@game-agent/tools): defineTool schema DSL, scoped allow/deny restrictions, monotonic guards, and native/PTC batch dispatch."
kind: "package-reference"
---

# @game-agent/tools

English | [中文](README.zh.md)

## Summary

`@game-agent/tools` provides `ctx.tools` (`ToolsService`), the central registry, validation DSL (`defineTool`), restriction/guard layer, and execution pipeline for model-callable tools. Plugins register tools with typed `ParameterSchemaSpec` inputs and `output.schema` declarations, while per-agent scopes apply `restrict()` (`allow`/`deny`) masks, `guard()` checks, and step-time `when` conditions. Choose this package whenever registering or executing agent tools; actual execution strategies (`NativeToolExecutor` or `PtcExecutor`) are mounted separately via `ctx.tools.setExecutor()`. Registering or restricting the reserved `run_code` name always fails.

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

Mount `@game-agent/tools` alongside `@game-agent/system-prompt` and an executor plugin (`@game-agent/tool-executor-native` or `@game-agent/tool-executor-ptc`) to enable model tool calling.

### When to choose it

Choose `@game-agent/tools` as the peer dependency for every tool plugin (`defineTool`), policy hook (`tools/pre-execute`, `tools/execute`, `tools/post-execute`, `tools/result`), or scoped `restrict()`/`guard()` filter. Legacy `mode` and `maxParallelSubCalls` config fields on `@game-agent/tools` are rejected (`z.never()`); configure execution mode by mounting the chosen executor plugin.

### Minimal configuration

Mount `@game-agent/tools` in Kernel YAML with no configuration fields:

```yaml
- id: tools
  name: '@game-agent/tools'
```

See [`src/index.ts`](src/index.ts), [`src/schema.ts`](src/schema.ts), and [`src/contracts.ts`](src/contracts.ts) for `ToolsService`, `defineTool()`, `ToolDefinition`, and `ToolExecutionPipeline`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how scoped visibility, schema validation, and the execution pipeline work; usage is covered in [Use this package](#use-this-package).

### Design concept

`ToolsService` (`inject = ['systemPrompt']`) maintains `ScopedLayers` of tool definitions, `allow`/`deny` restrictions (intersected over inherited global/ancestor tools while keeping a scope's own registrations visible), and monotonic `ToolGuard` predicates. `defineTool()` compiles `ParameterSchemaSpec` into `ParameterJsonSchema` and enforces `assertSupportedJsonSchema()` on `output.schema`. Before a step runs, `resolve()` freezes a `ResolvedToolSet` by evaluating `when` activation hooks. During `execute()`, the active `ToolExecutor` delegates each call through `ToolExecutionPipeline` (`./pipeline`): check guards, validate arguments via `validateArgs()`, run scoped `tools/pre-execute` (approval/denial/cancel), `tools/execute` (timeout/retry wrappers), `definition.execute()`, output validation, `tools/post-execute`, and frozen `tools/result` emission. `executeToolBatch()` uses exclusive barriers for non-concurrency-safe calls and a bounded rolling pool for parallel-safe calls.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `ToolsService` (`ctx.tools`), `register()`, `restrict()`, `resolve()`, `guard()`, and `setExecutor()` |
| [`src/contracts.ts`](src/contracts.ts) | `ToolDefinition`, `ToolExecution`, `ToolRunContext`, `ToolGuard`, and `RUN_CODE_NAME` |
| [`src/schema.ts`](src/schema.ts) | `defineTool()`, `ParameterSchemaSpec` DSL, `validateArgs()`, and `projectToolSchema()` |
| [`src/json-schema.ts`](src/json-schema.ts) | Enforced JSON Schema subset (`assertSupportedJsonSchema()`, `validateJsonSchemaValue()`) |
| [`src/pipeline.ts`](src/pipeline.ts) | `ToolExecutionPipeline`, cancellation fusing, guard/hook stages, and `executeToolBatch` |
| [`src/batch.ts`](src/batch.ts) | Rolling parallel pool and exclusive barrier batch scheduler |
| [`src/executor.ts`](src/executor.ts) | `ToolExecutor`, `ToolBatchInput`, `ToolBatchResult`, and `ToolExecutorUnavailableError` |
| [`src/events.ts`](src/events.ts) | Scoped `tools/pre-execute`, `tools/execute`, `tools/post-execute`, `tools/result`, and `tools/change` |
| [`src/presentation.ts`](src/presentation.ts) | Provider-neutral `ToolCallView` and `ToolResultView` render-intent types |
| [`src/error-codes.ts`](src/error-codes.ts) | Persisted approval and context error constants (`APPROVAL_REJECTED`, etc.) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [Adding a tool](../../../docs/cookbook/adding-a-tool.md) — cookbook guide to authoring tools with `defineTool()`.
- [`@game-agent/tool-executor-native`](../tool-executor-native/README.md) — direct batch `ToolExecutor` plugin.
- [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.md) — programmatic `run_code` `ToolExecutor` plugin.
- [`@game-agent/system-prompt`](../system-prompt/README.md) — receives tool schemas projected by `ToolsService`.

-----

<a id="model-experience"></a>
## Model Experience

### `ToolsService` schema projection and pipeline results

#### What the model sees

The model receives `ToolSchema[]` projections produced by the mounted `ToolExecutor.describe()` (native function schemas via `projectToolSchema()` or PTC `run_code` plus SDK types), filtered per step by `resolve()` and `restrict()`, and lossless JSON tool result `ContentBlock[]` rendered by `definition.output.render()` or structured error diagnostics.

#### Token effect

Only tools visible in the agent's scope whose `when` activation predicate passes are projected into the model's `ToolSchema[]` for that step, saving schema tokens for disabled or restricted capabilities.

#### KV Cache effect

While registered tools, `restrict()` masks, and `when` predicates stay constant for a session, `systemPrompt`'s `toolOrder` or code-unit sorting keeps tool schemas stable in the KV Cache prefix; dynamic `when` toggles alter the schema prefix when tool visibility changes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect strict schema, executor, and scope invariants:

- **Requires an explicit `ToolExecutor` plugin**: `ctx.tools.execute()` and prompt assembly throw `ToolExecutorUnavailableError` unless `@game-agent/tool-executor-native` or `@game-agent/tool-executor-ptc` (or `setExecutor()`) is active in the scope or an ancestor.
- **Reserved `run_code` name**: `register()` and `restrict()` reject `run_code` (`RUN_CODE_NAME`) so PTC mode never collides with end-capability tools.
- **`restrict()` requires a scoped context and known global tools**: Calling `tools.restrict()` on the root context, with empty `allow`/`deny`, or naming unknown global tools throws immediately.
- **Legacy `mode` and `maxParallelSubCalls` config keys rejected**: `ToolsService.Config` marks both keys `z.never()` after moving executor selection to separate plugins.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
