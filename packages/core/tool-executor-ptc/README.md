---
description: "Programmatic tool-calling executor plugin (@game-agent/tool-executor-ptc): exposes run_code, generates TypeScript SDK declarations, and routes nested calls through ToolsService."
kind: "package-reference"
---

# @game-agent/tool-executor-ptc

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-executor-ptc` is a Kernel plugin (`name = 'ptc-tool-executor'`) that mounts `PtcExecutor` onto `ctx.tools.setExecutor()` using `ctx.ptcRuntime`. Instead of exposing every registered tool as a separate native schema, it exposes only the `run_code` transport tool, injects `tools:ptc-only` and `tools:sdk` TypeScript SDK prompt sections (`renderToolsSdk()`), and dispatches nested program calls through `ToolExecutionPipeline` under timeout-scaled subcall quotas and concurrency limits. Choose this package when models should batch or compose tool calls inside TypeScript programs. Direct calls to tools other than `run_code` are rejected.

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

Mount `@game-agent/tool-executor-ptc` alongside `@game-agent/tools`, `@game-agent/system-prompt`, and a `@game-agent/ptc-runtime` provider (`ctx.ptcRuntime`) in the target scope.

### When to choose it

Choose `@game-agent/tool-executor-ptc` when models benefit from writing short TypeScript programs that loop, filter, or combine multiple tool calls in one turn. Use [`@game-agent/tool-executor-native`](../tool-executor-native/README.md) when direct native tool schemas are preferred or no `ptcRuntime` is mounted.

### Minimal configuration

Mount `@game-agent/tool-executor-ptc` in Kernel YAML with optional subcall rate and parallelism caps:

```yaml
- id: tool-executor-ptc
  name: '@game-agent/tool-executor-ptc'
  config:
    maxSubCallsPerMinute: 1024
    maxParallelSubCalls: 10
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxSubCallsPerMinute` | `number` | `1024` | Nested tool-call attempts allowed per minute of resolved runtime timeout (minimum `1`) |
| `maxParallelSubCalls` | `number` | `10` | Maximum concurrent concurrency-safe subcalls inside one program (`1` forces serial subcalls) |

See [`src/index.ts`](src/index.ts) and [`src/config.ts`](src/config.ts) for `PtcExecutor`, `createRunCodeTool()`, `renderToolsSdk()`, and `tools/ptc-dispatch-log`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `PtcExecutor` generates SDK prompts, enforces subcall limits, and logs dispatches; configuration is covered in [Use this package](#use-this-package).

### Design concept

`PtcExecutor` (`inject = ['tools', 'systemPrompt', 'ptcRuntime']`) exposes two prompt sections (`tools:ptc-only` at `PTC_ONLY` order and `tools:sdk` at `TOOLS_SDK` order, both with `interpolate: false`). `renderToolsSdk()` converts JSON Schemas via `jsonSchemaToTs()` into TypeScript interfaces and callable declarations matching `runtime.programFormat`. `describe()` emits only the single `run_code` schema (`RUN_CODE_NAME`), while `pipeline` rejects direct top-level calls to any other tool. Inside `createRunCodeTransport()`, `PtcCalls` manages cancellation, nested tool dispatch through the guarded `ToolExecutionPipeline`, timeout-scaled call budgets (`ToolCallLimitExceededError`), image attachment substitution (`substituteProgramImages()`), and `tools/ptc-dispatch-log` waterfall filtering for durable `tool/ptc-dispatch` events. `reset(agent)` clears retained runtime state and injects a reset notice when `runtime.retainsState` is true.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcExecutor`, `name = 'ptc-tool-executor'`, `inject`, `apply()`, and `reset()` |
| [`src/config.ts`](src/config.ts) | `Config` schema (`maxSubCallsPerMinute`, `maxParallelSubCalls`) |
| [`src/ptc.ts`](src/ptc.ts) | `createRunCodeTransport()`, `requirePtcRuntime()`, and nested dispatch bridge |
| [`src/run-code.ts`](src/run-code.ts) | `createRunCodeTool()` for explicit-runtime program tools |
| [`src/ts-types.ts`](src/ts-types.ts) | `jsonSchemaToTs()` and `renderToolsSdk()` TypeScript SDK codegen |
| [`src/ptc-calls.ts`](src/ptc-calls.ts) | `PtcCalls` tracking active executions, nested calls, and reset fencing |
| [`src/program-images.ts`](src/program-images.ts) | `substituteProgramImages()` handling attachment image entries in results |
| [`src/errors.ts`](src/errors.ts) | `ToolCallLimitExceededError`, `CodeRunFailedError`, and `CodeResetFailedError` |
| [`src/runtime-types.ts`](src/runtime-types.ts) | `tools/ptc-dispatch-log` waterfall event declaration |
| [`src/types.ts`](src/types.ts) | `PtcDispatchStartEventData` and `PtcDispatchEventData` |
| [`src/client.ts`](src/client.ts) | Browser-safe re-export of `./types.ts` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/core/`](../README.md) — group overview of runtime and loop packages.
- [`@game-agent/tools`](../tools/README.md) — `ToolsService`, `ToolExecutionPipeline`, and `RUN_CODE_NAME` reservation.
- [`@game-agent/tool-executor-native`](../tool-executor-native/README.md) — direct native function-calling executor alternative.
- [`@game-agent/ptc-runtime`](../../ptc-runtime/ptc-runtime/README.md) — underlying `ctx.ptcRuntime` sandbox evaluator interface.

-----

<a id="model-experience"></a>
## Model Experience

### `run_code`, `tools:ptc-only`, and `tools:sdk`

#### What the model sees

The model sees only the `run_code` tool schema, the `tools:ptc-only` system instruction prohibiting direct calls to other tools, and the `tools:sdk` TypeScript declarations generated by `renderToolsSdk()`, plus curated program return values and errors (`CodeRunFailedError`).

#### Token effect

Replaces many individual tool JSON schemas with one `run_code` schema plus compact TypeScript SDK signatures in `tools:sdk`, and reduces multi-step intermediate tool-result tokens because programs filter or aggregate nested tool outputs before returning.

#### KV Cache effect

`tools:ptc-only` and `tools:sdk` sit in the `systemPrompt` with `interpolate: false`; as long as visible tool registrations stay constant, the SDK prompt and `run_code` schema remain stable across turns in the KV Cache.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect PTC runtime requirements and dispatch isolation:

- **Requires `ctx.ptcRuntime`**: `PtcExecutor` injects `ptcRuntime` and throws if no supported PTC runtime provider (for example `@game-agent/ptc-runtime-node`) is active in the scope.
- **Direct non-`run_code` tool calls fail**: Calling any registered capability tool directly from the model response fails with `ToolNotFoundError` directing the model to call it inside `run_code`.
- **`reset()` requires a stateful runtime**: Calling `PtcExecutor.reset()` throws `CodeResetFailedError` if `runtime.retainsState` is `false`.
- **Single executor per scope**: Mounting `@game-agent/tool-executor-ptc` fails if another `ToolExecutor` is already registered in the same scope.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
