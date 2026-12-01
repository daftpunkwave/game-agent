---
description: "Abstract PTC execution seam (ctx.ptcRuntime): defines PtcRuntime, async host binding namespaces, PtcImage/PtcInspectableValue wrappers, and PtcRunResult failure outcomes."
kind: "package-reference"
---

# @game-agent/ptc-runtime

English | [中文](README.zh.md)

## Summary

`@game-agent/ptc-runtime` defines `ctx.ptcRuntime` (`PtcRuntime`), the abstract service seam for executing model-written programs against host async bindings. Program errors, timeouts, aborts, and substrate exits resolve inside `PtcRunResult.error`, while contract misuse rejects with `PtcRuntimeError`. Choose this package when implementing a PTC execution backend or consuming `ctx.ptcRuntime` (such as `@game-agent/tool-executor-ptc`), and mount a concrete provider like `@game-agent/ptc-runtime-node` in profiles. Runtimes treat programs as untrusted peers and remain unaware of tool schemas or sessions.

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

Consumers call `ctx.ptcRuntime.resolve(request)` and `ctx.ptcRuntime.run(spec)` to evaluate code with structured JSON-compatible host bindings and captured `output` streams.

### When to choose it

Depend on `@game-agent/ptc-runtime` when authoring a tool executor that runs model-generated programs or building an alternative PTC runtime substrate (for example a container or worker-thread provider). In profile configurations, mount [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.md) rather than this abstract seam package alone.

### Minimal configuration

`@game-agent/ptc-runtime` exports the abstract `PtcRuntime` class and data wrappers without a standalone plugin `Config`; consumers inject `ptcRuntime` and resolve/run specs programmatically:

```ts
const spec = ctx.ptcRuntime.resolve({
  program: 'return await tools.ping({})',
  bindings: [{ global: 'tools', functions: { ping: async () => 'pong' } }],
})
const result = await ctx.ptcRuntime.run(spec)
```

See [`src/index.ts`](src/index.ts) for `PtcRuntime`, `PtcRuntimeError`, and reserved-word constants, and [`src/types.ts`](src/types.ts) for `PtcRunRequest`, `PtcRunSpec`, and `PtcRunResult`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains key seam invariants, value wrappers, and failure separation; usage is covered in [Use this package](#use-this-package).

### Design concept

`PtcRuntime` splits validation (`resolve`) from execution (`run`), supporting optional `stateOwner`-keyed in-memory retention (`release`) and pre-admission `registerEnvironmentInitializer()` hooks. Host bindings expose namespaces (`PtcBindingNamespace`) with optional typed error constructors (`PtcBindingErrorClass`), rejecting ECMAScript reserved words (`RESERVED_BINDING_WORDS`), output globals (`console`, `inspect`, `Image` in `RESERVED_BINDING_GLOBALS`), and reserved error fields (`name`, `message`, `stack` in `RESERVED_ERROR_MEMBERS`). Binding results return lossless `PtcJsonValue`, immutable `PtcImage` references (`@game-agent/attachment`), or `PtcInspectableValue` objects carrying custom host-authored inspection text. Execution failures return orthogonally in `PtcRunFailure.kind` (`exception`, `timeout`, `abort`, `worker-exit`, `invalid-output`, `output-limit`, `protocol`, `sandbox-unavailable`), leaving `PtcRuntimeError` (`PTC_RUNTIME_UNAVAILABLE`, `PTC_RUNTIME_CONFLICT`, `PTC_RUNTIME_INVALID_ARGUMENT`) strictly for contract violations.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `PtcRuntime` abstract service, `PtcRuntimeError`, and reserved binding word/global sets |
| [`src/types.ts`](src/types.ts) | `PtcProgramFormat`, `PtcBindingNamespace`, `PtcRunRequest`, `PtcRunSpec`, `PtcRunFailure`, and `PtcRunResult` |
| [`src/image.ts`](src/image.ts) | `PtcImage` immutable wrapper pairing an execution-world path with an `ImageAttachmentRef` |
| [`src/inspectable-value.ts`](src/inspectable-value.ts) | `PtcInspectableValue` wrapper pairing JSON data with explicit direct-inspection text |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.md) — concrete Node subprocess implementation of `PtcRuntime`.
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.md) — primary consumer executing `run_code` over `ctx.ptcRuntime`.
- [`@game-agent/sandbox`](../../sandbox/sandbox/README.md) — `SandboxExecutionPolicy` and `SandboxMode` contracts referenced by `PtcRunRequest`.
- [`@game-agent/attachment`](../../attachment/attachment/README.md) — `ImageAttachmentRef` carried by `PtcImage` outputs.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `executionInstructions`, `output` (`text` / `image`), and `PtcRunResult` values formatted for the model by consumers such as [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.md).

#### KV Cache effect

None directly; this abstract service definition adds no prompt sections or tool schemas on its own.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of the `@game-agent/ptc-runtime` service definition:

- Abstract contract only: profiles must mount a concrete provider such as [`@game-agent/ptc-runtime-node`](../ptc-runtime-node/README.md) to populate `ctx.ptcRuntime`.
- Lossless JSON boundary only: `PtcBindingFunction` arguments and completion values must serialize as `PtcJsonValue` (plus `PtcImage` / `PtcInspectableValue` on binding returns), and bindings cannot shadow `console`, `inspect`, `Image`, or ECMAScript reserved words.
- Base class defaults omit retention and initialization: default `release()` is a no-op and default `registerEnvironmentInitializer()` throws unsupported unless overridden by a stateful provider.
- Caller-owned binding settlement on abort: firing `PtcRunRequest.signal` halts program waiting and returns `kind: 'abort'`, while any already-dispatched host binding promises remain the caller's responsibility to settle.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
