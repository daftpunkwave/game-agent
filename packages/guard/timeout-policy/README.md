---
description: "Cooperative tools/execute timeout policy that arms per-tool timeoutMs deadlines on exec.signal and returns TOOL_TIMEOUT on expiry."
kind: "package-reference"
---

# @game-agent/tool-call-timeout-policy

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-call-timeout-policy` enforces cooperative deadlines on tools that declare a `timeoutMs` budget without racing or abandoning running promises. When installed, it intercepts `tools/execute`, swaps a derived deadline signal from `@game-agent/timeout` onto `exec.signal`, restores the caller's signal before post-execute hooks run, and substitutes a structured `TOOL_TIMEOUT` error result only if its own deadline fired. Tools without `timeoutMs` pass through untouched, and upstream caller cancellations retain `TOOL_ABORTED` instead of being misclassified as timeouts.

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

Mount `@game-agent/tool-call-timeout-policy` when your deployment runs tools that declare `timeoutMs` and honor `exec.signal` for cancellation.

### When to choose it

Choose `@game-agent/tool-call-timeout-policy` to standardize `TOOL_TIMEOUT` reporting across all budgeted tools in one `tools/execute` listener rather than duplicating timers per tool. Avoid expecting it to force-kill uncooperative tools that ignore `exec.signal`, because it awaits tool quiescence after abort.

### Minimal configuration

This plugin declares `name = 'timeout-policy'`, `inject = ['tools']`, and requires no `Config` fields (`apply(ctx)`):

```yaml
- id: timeout-policy
  name: '@game-agent/tool-call-timeout-policy'
```

The package exports [`TOOL_TIMEOUT`](src/index.ts#L25), `name`, `inject`, and `apply` in [`src/index.ts`](src/index.ts).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the wrapper scopes deadline attribution and signal restoration around `tools/execute`; public setup and exports are covered in [Use this package](#use-this-package).

### Design concept

Inside `ctx.on('tools/execute', ...)`, `apply` reads `ctx.tools.get(exec.name, exec.agent)?.timeoutMs`. When undefined, it returns `next()` without altering `exec.signal`. Otherwise it allocates `using d = deadline(exec.signal, timeoutMs, TOOL_TIMEOUT)` from `@game-agent/timeout`, sets `exec.signal = d.signal` for downstream execution, and restores the original `exec.signal` in a `finally` block so `tools/post-execute` never observes the plugin's aborted deadline signal. After `await next()` resolves, it checks `timeoutOf(d.signal, TOOL_TIMEOUT) !== undefined`: scoping `timeoutOf` to `TOOL_TIMEOUT` ensures an outer wrapper's deadline or caller cancellation leaves the upstream error intact, while this plugin's own expiry replaces the result with `{ content: [{ type: 'text', text: 'Error: tool call timed out after <timeoutMs>ms' }], isError: true, error: { message, info: { name: 'ToolTimeoutError', code: TOOL_TIMEOUT } } }`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TOOL_TIMEOUT` constant, `inject: ['tools']`, and cooperative `apply` wrapper |
| [`locale/en.json`](locale/en.json) | English plugin metadata title (`tool-call-timeout-policy`) |
| [`locale/zh.json`](locale/zh.json) | Chinese plugin metadata title |
| [`tests/timeout-policy.spec.ts`](tests/timeout-policy.spec.ts) | Fake-timer deadline, upstream-abort attribution, HMR disposal, and loader-unwrap specs |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [guard/ package group](../README.md) — overview of tool-call guard plugins.
- [@game-agent/timeout](../../util/timeout/README.md) — `deadline` and `timeoutOf` primitives used to isolate timeout attribution.
- [@game-agent/tools](../../core/tools/README.md) — `ToolDefinition.timeoutMs`, `TOOL_ABORTED`, and `tools/execute` waterfall contract.
- [@game-agent/repeat-tool-reminder](../repeat-tool-reminder/README.md) — sibling guard plugin detecting consecutive repeated calls.

-----

<a id="model-experience"></a>
## Model Experience

### `tools/execute` timeout substitution

#### What the model sees

When a tool completes within budget or declares no `timeoutMs`, the model sees its normal `ToolExecutionResult`. When the tool's `timeoutMs` expires, the wrapper replaces whatever abort output the tool produced with `Error: tool call timed out after <timeoutMs>ms` (`isError: true`, `error.info: { name: 'ToolTimeoutError', code: 'TOOL_TIMEOUT' }`).

#### Token effect

Adds zero tokens on fast or unbudgeted tool calls; on timeout, collapses potentially verbose provider abort output into a fixed single-line error message (~12 tokens).

#### KV Cache effect

Executes purely around tool dispatch without modifying tool schemas, system prompts, or prior messages, preserving prompt-prefix KV Cache hits across turns.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current implementation limits verified from source and tests:

- Enforces timeouts cooperatively only: if a tool ignores `exec.signal` and never settles, `await next()` stays pending indefinitely because the wrapper intentionally avoids `Promise.race` abandonment.
- Exposes no plugin-level default timeout or override `Config`; tools that omit `timeoutMs` on their `ToolDefinition` run without a deadline.
- Retains a pending naming decision noted in [`src/index.ts`](src/index.ts): npm name is `@game-agent/tool-call-timeout-policy` while folder and plugin `name` use `timeout-policy` (potential rename to `@game-agent/timeout-guard` deferred before first tagged release).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
