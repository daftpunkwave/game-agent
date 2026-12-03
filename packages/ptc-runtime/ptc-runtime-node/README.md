---
description: "Node PTC runtime provider (NodePtcRuntime): executes TypeScript programs in sandboxed Node child processes with per-call, REPL, scoped REPL, and VM Script evaluators and policy invalidation."
kind: "package-reference"
---

# @game-agent/ptc-runtime-node

English | [中文](README.zh.md)

## Summary

`@game-agent/ptc-runtime-node` implements `ctx.ptcRuntime` (`NodePtcRuntime`) by running TypeScript programs in sandboxed Node subprocesses over a bounded `birpc` newline-delimited JSON channel. It supports `per-call` async function bodies, `persistent-in-memory` REPL or scoped REPL contexts (default), and `vm-script` evaluation with optional `scriptPersistence`. Choose this package in profile bundles alongside `@game-agent/sandbox-policy` and `@game-agent/subprocess`. Programs accept only erasable TypeScript syntax, start with a scrubbed OS environment, and invalidate retained processes whenever a session changes `sandbox/mode`.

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

Mount `@game-agent/ptc-runtime-node` in profiles that expose `run_code` or call `ctx.ptcRuntime` on Node.js.

### When to choose it

Choose `@game-agent/ptc-runtime-node` as the concrete `ctx.ptcRuntime` provider whenever `fs`, `subprocess`, `sandbox`, and `sandboxPolicy` are mounted. Profile editors can import [`@game-agent/ptc-runtime-node/configuration`](src/configuration.ts) for `resolvePersistentExecution()`, and packaged/worker boots import `@game-agent/ptc-runtime-node/process` for `runNodeMain`.

### Minimal configuration

Mount `@game-agent/ptc-runtime-node` with schema defaults (`persistent-in-memory` with scoped REPL statements):

```yaml
- id: ptc-runtime
  name: '@game-agent/ptc-runtime-node'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `executionMode` | `'per-call' \| 'persistent-in-memory' \| 'vm-script'` | `'persistent-in-memory'` | Evaluator lifetime: fresh process per call, retained REPL per owner, or VM Script |
| `scriptPersistence` | `boolean` | `false` | Retain a Script context per `stateOwner`; valid only when `executionMode` is `'vm-script'` |
| `replScoped` | `boolean` | `true` for `persistent-in-memory`, else `false` | Copy earlier top-level bindings into each scoped REPL program; valid only with `'persistent-in-memory'` |
| `timeoutMs` | `number` | `120_000` | Default elapsed execution budget in milliseconds |
| `maxTimeoutMs` | `number` | `600_000` | Upper bound for caller-requested numeric `timeoutMs` |
| `maxOutputBytes` | `number` | `67_108_864` | Combined byte budget (`>= 4`) for captured output and terminal completion/error |
| `maxOldGenerationSizeMb` | `number` | `512` | V8 old-generation heap cap per worker process in MiB |
| `maxMessageBytes` | `number` | `134_217_728` | Max RPC frame, pending binding argument, and queued output bytes |
| `maxPendingCalls` | `number` | `128` | Maximum concurrent host binding invocations allowed per run |
| `stopGraceMs` | `number` | `3_000` | Cooperative stop grace window before process termination |
| `graceMs` | `number` | `3_000` | Managed process shutdown and output-stream drain window |
| `launch` | `LaunchConfig` | Auto-detected `node-script` or `embedded` | Explicit worker `executable` and optional `bootstrapPath` override |

See [`src/config.ts`](src/config.ts) for validation rules and [`src/index.ts`](src/index.ts) for `NodePtcRuntime`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains TypeScript erasure, evaluators, RPC framing, and policy invalidation; configuration is covered in [Use this package](#use-this-package).

### Design concept

`NodePtcRuntime` injects `['fs', 'subprocess', 'sandbox', 'sandboxPolicy']` and delegates mode selection to `createExecution()`, erasing TypeScript via Node's `stripTypeScriptTypes` (suppressing experimental runtime warnings in `src/environment.ts`). Each `ProgramWorker` spawns a sandboxed child running `runNodeMain` over an inherited private control channel (`birpc` over newline-delimited JSON, `PROGRAM_PROTOCOL_VERSION = 5`), scrubbing `process.env` down to minimal startup paths (`STARTUP_ENVIRONMENT_NAMES`) and tracking output budgets via `OutputLedger`. Retained workers stay mapped per `stateOwner` in a `WeakMap` until `release(owner)` or until `PolicyProcesses` observes a committed `sandbox/mode` session event and drains invalidated processes before admitting subsequent runs. Complete output notifications are admitted in their receive turn, before a same-turn cancellation can close output admission; notifications received after cancellation are still discarded.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `NodePtcRuntime` service, environment initializer registration, and admission/drain lifecycle |
| [`src/config.ts`](src/config.ts) | `NodeConfig` schema, `resolveReplScoped()`, and `validateConfig()` bounds |
| [`src/configuration.ts`](src/configuration.ts) | `resolvePersistentExecution()` pure config helper (`./configuration` export) |
| [`src/execution.ts`](src/execution.ts) | `createExecution()`, TypeScript stripping, mode `executionInstructions`, and `stateOwner` tracking |
| [`src/worker.ts`](src/worker.ts) | `ProgramWorker` host process lifecycle, binding dispatch, and timeout/abort enforcement |
| [`src/process.ts`](src/process.ts) | `runNodeMain` child RPC loop (`./process` export) with `bootstrap.ts` and `evaluators/` |
| [`src/policy-processes.ts`](src/policy-processes.ts) | `PolicyProcesses` tracker invalidating retained workers on session `sandbox/mode` changes |
| [`src/launch.ts`](src/launch.ts) | `resolveLaunch()` and `bootstrapArgs()` for `node-script` and `embedded` worker modes |
| [`src/protocol.ts`](src/protocol.ts) | `PROGRAM_PROTOCOL_VERSION` (`5`), `HostMethods`, `ProgramMethods`, and `readProgramResult()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/ptc-runtime`](../ptc-runtime/README.md) — abstract `PtcRuntime` contract implemented by `NodePtcRuntime`.
- [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.md) — injects `NodePtcRuntime.executionInstructions` and runs model code via `run_code`.
- [`@game-agent/sandbox-policy`](../../sandbox/sandbox-policy/README.md) — resolves `SandboxExecutionPolicy` and commits `sandbox/mode` changes.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — spawns and tears down managed child processes and inherited control pipes.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `NodePtcRuntime.executionInstructions` surfaced by [`@game-agent/tool-executor-ptc`](../../core/tool-executor-ptc/README.md) to explain syntax limits, `inspect(...values)`, module imports, and state retention.

#### KV Cache effect

Preserves KV Cache across turns when `executionMode`, `replScoped`, and `scriptPersistence` stay constant because `executionInstructions` are fixed at provider construction.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of `@game-agent/ptc-runtime-node`:

- Erasable TypeScript syntax only: Node `stripTypeScriptTypes` rejects `enum`, `namespace`, and parameter properties.
- Environment initializer restrictions: `registerEnvironmentInitializer()` works only when `executionMode` is `'persistent-in-memory'`, accepts only one initializer, and fails if called after the first admitted run or disposal.
- Single-flight owner and fixed policy: concurrent `run()` calls sharing a `stateOwner` or differing from the retained worker's sandbox policy reject with `PTC_RUNTIME_CONFLICT`, and session `sandbox/mode` changes invalidate and discard retained variables.
- Memory and cross-realm limits: `maxOldGenerationSizeMb` bounds only V8 old-generation heap (excluding native allocations), and objects returned in `vm-script` or from host bindings may cross V8 realms so `instanceof Array` or `instanceof Error` can differ from host constructors.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
