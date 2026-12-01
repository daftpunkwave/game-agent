---
description: "Fiber-scoped timer service (@game-agent/kernel-timer): mixes timeout, interval, throttle, and debounce onto ctx and cancels pending timers automatically on fiber disposal."
kind: "package-reference"
---

# @game-agent/kernel-timer

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel-timer` provides `ctx.timer` (`TimerService`), mixing `timeout`, `interval`, `throttle`, and `debounce` (plus deprecated `setTimeout`/`setInterval` aliases) directly onto every `@game-agent/kernel` `Context`. Every timer, promise, async iterator, and scheduled wrapper registers a `ctx.effect()` hook on the caller's context, so unloading or reloading a plugin fiber automatically clears active handles and rejects awaiting promises cleanly. Choose this package for all transient timers inside kernel plugins. For persistent host reminders across restarts, use `@game-agent/schedule` instead.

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

Mount `@game-agent/kernel-timer` once on the root `Context` so plugins can call `ctx.timeout()`, `ctx.interval()`, `ctx.throttle()`, and `ctx.debounce()` safely under fiber cleanup.

### When to choose it

Choose `@game-agent/kernel-timer` whenever a plugin needs short-lived in-memory timers, async delays (`await ctx.timeout(ms)`), tick iterators (`for await (const _ of ctx.interval(ms))`), or debounced/throttled callbacks bound to fiber disposal. For durable reminders surviving restarts, use [`@game-agent/schedule`](../../schedule/schedule/README.md).

### Minimal configuration

Mount `@game-agent/kernel-timer` in Kernel YAML (it defines no `Config` fields):

```yaml
- id: timer
  name: '@game-agent/kernel-timer'
```

Methods mixed onto `Context` in [`src/index.ts`](src/index.ts):

| Method | Signature highlights | Disposal behavior |
|---|---|---|
| `ctx.timeout` | `(cb, delay) => dispose` or `(delay) => Promise<void>` | Clears `setTimeout`; rejects pending promise with `'Context has been disposed'` |
| `ctx.interval` | `(cb, delay) => dispose` or `(delay) => AsyncIterableIterator<void>` | Clears `setInterval`; rejects pending iterator waiters on disposal |
| `ctx.throttle` | `(cb, delay, noTrailing?) => Scheduled` | Clears pending trailing timer and ignores subsequent calls |
| `ctx.debounce` | `(cb, delay) => Scheduled` | Clears pending timer and ignores subsequent calls |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how `TimerService` binds timers to caller fibers; usage is covered in [Use this package](#use-this-package).

### Design concept

`TimerService` extends `Service`, registers itself as `'timer'`, and calls `ctx.mixin('timer', ['timeout', 'interval', 'throttle', 'debounce', 'setTimeout', 'setInterval'])`. Because `Service` uses `ReflectService` caller tracking, calling `ctx.timeout(...)` from a downstream plugin registers `ctx.effect()` on that caller's `Context` rather than `TimerService`'s root fiber. Promise-based `timeout(delay)` and async-iterator `interval(delay)` reject pending callers with `new Error('Context has been disposed')` when the caller fiber unloads before completion.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `TimerService` (`ctx.timer`), `Context` augmentation, and mixin registration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of the kernel family.
- [`@game-agent/kernel`](../kernel/README.md) — `Service`, `ctx.mixin()`, and `ctx.effect()` lifecycle guarantees.
- [`@game-agent/kernel-hmr`](../hmr/README.md) — relies on `ctx.debounce()` to coalesce rapid file change events.
- [`@game-agent/schedule`](../../schedule/schedule/README.md) — persistent host-wide scheduling alternative for durable reminders.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel-timer` provides fiber-scoped JavaScript timer primitives with no model-facing prompts or tools.

#### KV Cache effect

None, as `@game-agent/kernel-timer` produces no LLM messages, system prompts, or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect in-memory JavaScript timer semantics:

- **In-memory timers only**: Active timeouts and intervals vanish on process exit or fiber disposal without durable persistence.
- **Subject to Node.js `setTimeout`/`setInterval` 32-bit delay limits**: Delays are passed directly to Node/browser `setTimeout` and `setInterval` without clamping or long-delay chaining.
- **Deprecated `setTimeout`/`setInterval` aliases**: `ctx.setTimeout` and `ctx.setInterval` remain only as `@deprecated` aliases forwarding to `timeout()` and `interval()`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
