---
description: "Zero-dependency timeout arithmetic (clampTimeout), AbortSignal-based deadline and idleWatchdog timers, and TimeoutReason classification."
kind: "package-library"
---

# @game-agent/timeout

English | [中文](README.zh.md)

## Summary

`@game-agent/timeout` provides shared timeout arithmetic, `AbortSignal` fusion, and failure classification for **game-agent** LLM, tool, API, and subprocess packages. `clampTimeout` validates positive finite delays against backend caps, `deadline` fuses an optional upstream `AbortSignal` with a `setTimeout` carrying a capability-owned `TimeoutReason`, and `idleWatchdog` arms a rearmable per-demand timer around `AsyncIterator.next()`. `timeoutOf` extracts a matching `TimeoutReason` from a signal or caught abort error. The library only notifies through `AbortSignal`; callers own stopping work.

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

### When to use it

Use `@game-agent/timeout` (consumed by `@game-agent/llm`, `@game-agent/llm-messages`, `@game-agent/tool-call-timeout-policy`, `@game-agent/tool-fs-search`, `@game-agent/jobs-local`, `@game-agent/ptc-runtime-node`, `@game-agent/subprocess-local`, and `@game-agent/api-*`) whenever coordinating caller cancellation with wall-clock or stream-idle deadlines. It is a plain timing library with no kernel plugin interface.

### Entry point

Validate delays with `clampTimeout`, create a scoped `deadline` (disposable via `using`) or `idleWatchdog`, and classify aborts with `timeoutOf`. See [`src/index.ts`](src/index.ts) for exact signatures.

```ts
import { clampTimeout, deadline, timeoutOf } from '@game-agent/timeout'

const ms = clampTimeout(requestedMs, 30_000, 120_000)
using limit = deadline(upstreamSignal, ms, 'BASH_TIMEOUT')
try {
  await runCommand({ signal: limit.signal })
} catch (error) {
  const timeout = timeoutOf(limit.signal, 'BASH_TIMEOUT')
  if (timeout !== undefined) { /* handle timeout.timeoutMs */ }
  throw error
}
```

`clampTimeout` throws on non-positive or non-finite requested delays (`0` never disables timeouts), while `deadline` treats `timeoutMs <= 0` as an internal no-timer sentinel forwarding only `upstream`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains `AbortSignal.any` race semantics and `idleWatchdog` demand racing; public contracts are covered in [Use this package](#use-this-package).

### Design concept

`assertTimerDelay` bounds timer delays to `(0, MAX_TIMER_DELAY_MS]` (`2_147_483_647` ms, Node's signed 32-bit `setTimeout` maximum). `deadline` creates a dedicated `AbortController` whose timer aborts with `new TimeoutReason(code, timeoutMs)` and merges it via `AbortSignal.any([upstream, timer.signal])`, ensuring whichever signal fires first fixes `signal.reason` so `timeoutOf` distinguishes local timeouts from upstream cancellation or nested deadlines with different codes. `idleWatchdog` arms its timer only while `next(iterator)` is awaiting a value, supports `pulse()` for non-yielding transport activity, and races `iterator.next()` against the timeout promise so an unresponsive stream rejects immediately at the idle deadline.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TimeoutReason`, `MAX_TIMER_DELAY_MS`, `clampTimeout`, `deadline`, `idleWatchdog`, and `timeoutOf` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/util/`](../README.md) — overview of the `util` package group.
- [`@game-agent/tool-call-timeout-policy`](../../guard/timeout-policy/README.md) — guard plugin applying timeout policies built on `@game-agent/timeout`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/timeout` manages abort signals and deadline arithmetic with no model-facing prompts, messages, or tools.

#### KV Cache effect

None, as `@game-agent/timeout` emits no prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect timer bounds and signal-only notification:

- **Signal notification only**: `deadline` and `idleWatchdog` do not terminate subprocesses, sockets, or iterators directly; callers must listen to `signal` and clean up abandoned demands.
- **32-bit timer ceiling (`MAX_TIMER_DELAY_MS`)**: Armed timers reject delays exceeding `2_147_483_647` ms (~24.8 days) to prevent Node.js from clamping them to `1` ms.
- **Single outstanding `idleWatchdog.next()`**: Calling `next()` while a previous demand is still pending or after disposal throws an error.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
