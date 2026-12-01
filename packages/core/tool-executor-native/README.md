---
description: "Native tool execution plugin (@game-agent/tool-executor-native): projects native ToolSchema definitions and executes batches through ToolExecutionPipeline."
kind: "package-reference"
---

# @game-agent/tool-executor-native

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-executor-native` is a Kernel plugin (`name = 'native-tool-executor'`) that mounts `NativeToolExecutor` onto `ctx.tools.setExecutor()`. It projects every visible `ToolDefinition` directly into model-facing native JSON function schemas (`projectToolSchema`) and executes each step's tool batch via `executeToolBatch` and `ToolExecutionPipeline` from `@game-agent/tools/pipeline`. Choose this package whenever the model should call registered tools directly as native function calls rather than inside a `run_code` program. Only one executor can be active per scope; mount `@game-agent/tool-executor-ptc` instead for PTC mode.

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

Mount `@game-agent/tool-executor-native` in the root deployment or an agent/preset scope alongside `@game-agent/tools` to select direct native tool execution.

### When to choose it

Choose `@game-agent/tool-executor-native` when the LLM should invoke tools one-for-one via native tool calling. When tools should instead be called programmatically from inside a single `run_code` sandboxed TypeScript program, mount [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.md) in that scope.

### Minimal configuration

Mount `@game-agent/tool-executor-native` in Kernel YAML (it defines no `Config` fields):

```yaml
- id: tool-executor-native
  name: '@game-agent/tool-executor-native'
```

See [`src/index.ts`](src/index.ts) for `NativeToolExecutor`, `name`, `inject`, and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `NativeToolExecutor` bridges `ToolsService` and `ToolExecutionPipeline`; usage is covered in [Use this package](#use-this-package).

### Design concept

`apply(ctx)` calls `ctx.tools.setExecutor(new NativeToolExecutor(ctx))` inside the mounting fiber, registering the executor for that scope and automatically clearing it on fiber disposal. `describe(tools)` maps each resolved `ToolDefinition` through `projectToolSchema(definition, false)` with no custom prompt sections. `execute(input)` delegates directly to `executeToolBatch(input, this.pipeline, this.maxParallel)` where `this.pipeline` is a `ToolExecutionPipeline(ctx)` and `maxParallel` defaults to `() => 10` (overridden by `AgentLoop`'s `maxParallelToolCalls` batch budget).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `NativeToolExecutor`, `name = 'native-tool-executor'`, `inject = ['tools']`, and `apply()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/tools`](../tools/README.md) — `ToolsService`, `ToolExecutionPipeline`, and `executeToolBatch`.
- [`@game-agent/tool-executor-ptc`](../tool-executor-ptc/README.md) — alternative programmatic `run_code` executor plugin.
- [`@game-agent/agent-loop`](../agent-loop/README.md) — supplies `maxParallelToolCalls` when invoking `ctx.tools.execute()`.

-----

<a id="model-experience"></a>
## Model Experience

### `NativeToolExecutor.describe()`

#### What the model sees

The model receives one native JSON function schema (`ToolSchema`) per visible, activated `ToolDefinition` in the calling agent's scope, without `run_code` wrapping or extra SDK prompt sections.

#### Token effect

Prompt token cost scales linearly with the number and parameter-schema complexity of visible tools in the scope.

#### KV Cache effect

Preserves the native tool-definition prefix across turns as long as the scope's resolved toolset and `@game-agent/system-prompt` ordering remain unchanged.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the single-executor-per-scope contract:

- **One active executor per scope**: Calling `ctx.tools.setExecutor()` in a scope where an executor is already set throws; mounting both native and PTC executors in the same scope fails unless isolated in separate child scopes.
- **Standalone `apply()` fixes default `maxParallel` to `10`**: Direct construction accepts a `maxParallel` callback, whereas `apply(ctx)` passes the default `() => 10` (caller `ToolBatchInput` and `AgentLoop` still bound batch concurrency).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
