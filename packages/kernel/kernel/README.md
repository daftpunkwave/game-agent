---
description: "Core reactive microkernel library (@game-agent/kernel): Context proxy containers, Service base class, plugin fibers, dependency injection, typed Events, and ctx.effect scopes."
kind: "package-library"
---

# @game-agent/kernel

English | [中文](README.zh.md)

## Summary

`@game-agent/kernel` is the foundational microkernel library powering plugin composition across **game-agent**. Callers construct a root `Context`, register services (`Service` subclasses or `ctx.provide()`), mount plugins (`ctx.plugin()`), declare dependencies (`inject`), and dispatch typed events (`emit`, `parallel`, `serial`, `bail`, `waterfall`). Every listener, timer, or resource registered through `ctx.effect()` unwinds automatically when a fiber updates or disposes. Use this library directly when booting an application or authoring plugins; it has no plugin entry of its own.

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

Every plugin package and host composition builds on `@game-agent/kernel` for `Context`, `Service`, `Fiber`, `EventsService`, and `ctx.effect()`. Use `ctx.get(name)` for optional services and `inject` for required dependencies.

### Entry point

Create a root `Context` and mount function or `Service` plugins directly with `ctx.plugin(...)`. See [`src/index.ts`](src/index.ts) and [`src/context.ts`](src/context.ts) for exact contracts.

```ts
import { Context, Service } from '@game-agent/kernel'

const ctx = new Context()
await ctx.plugin({
  name: 'example',
  apply(child) {
    child.effect(() => () => { /* cleanup on dispose */ })
  },
})
```

`ctx.plugin(...)` returns a `Fiber & PromiseLike<Fiber>` that resolves when startup settles and rejects with `ValidationError` or plugin errors on invalid config or init failure.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how contexts, fibers, services, and effects work; public usage is covered in [Use this package](#use-this-package).

### Design concept

`new Context()` returns a `Proxy` backed by `ReflectService.handler` that resolves service properties across isolation labels (`ctx[Context.isolate]`) and merges caller-visible intercept metadata (`ctx[Context.intercept]`). `RegistryService` normalizes function, object, and class plugins (`Service` subclasses) and spawns a `Fiber` tracking `FiberState`, declared `inject` services, and reversible `Effect` entries via `ctx.effect()` (including generator effects that `yield` cleanup hooks). `EventsService` supports five dispatch modes (`emit`, `parallel`, `serial`, `bail`, `waterfall`) plus context filtering via `Context.filter`. `LoggerService` provides named loggers (`ctx.logger(name)`) and pluggable `Exporter` instances.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public barrel exporting context, events, fiber, logger, reflect, registry, service, and utils |
| [`src/context.ts`](src/context.ts) | `Context` proxy container, `extend()`, `isolate()`, and `intercept()` |
| [`src/fiber.ts`](src/fiber.ts) | `Fiber`, `FiberState`, `Effect`, `ValidationError`, `resolveConfig()`, and teardown |
| [`src/registry.ts`](src/registry.ts) | `RegistryService` (`ctx.plugin`, `ctx.inject`), `Inject`, and `Plugin` normalization |
| [`src/service.ts`](src/service.ts) | `Service` base class, `[Service.init]`, `[Service.invoke]`, and intercept resolution |
| [`src/events.ts`](src/events.ts) | `EventsService` (`on`, `once`, `emit`, `parallel`, `serial`, `bail`, `waterfall`) |
| [`src/reflect.ts`](src/reflect.ts) | `ReflectService` (`get`, `set`, `provide`, `accessor`, `mixin`) and `locate()` |
| [`src/logger.ts`](src/logger.ts) | `LoggerService`, `Logger`, `Message`, `Exporter`, and `defaultFormatters` |
| [`src/utils.ts`](src/utils.ts) | `DisposableList`, `createCallable`, `joinPrototype`, `composeError`, and stack helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/kernel/`](../README.md) — group overview of all nine kernel packages.
- [Kernel Primer](../../../docs/kernel-primer.md) — hands-on guide to `Service`, `inject`, and `ctx.effect`.
- [`@game-agent/kernel-loader`](../loader/README.md) — declarative entry tree driving plugin mounts on `Context`.
- [`@game-agent/schema`](../schema/README.md) — configuration schema validator invoked by `resolveConfig()`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/kernel` is a pure plugin runtime container with no LLM messages, system-prompt sections, or model tools.

#### KV Cache effect

None, as `@game-agent/kernel` produces no model-facing prompt content or tool schemas.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the microkernel's dependency and lifecycle contracts:

- **Requires `@standard-schema/spec` for `Config` schemas**: `resolveConfig` validates plugin `Config` values through the Standard Schema (`~standard`) interface rather than arbitrary validation functions.
- **No declarative config-file persistence**: `Context` and `Fiber` manage in-memory plugin lifecycles only; file-backed entry trees and YAML overlays belong to `@game-agent/kernel-loader` and `@game-agent/kernel-include`.
- **Single provider per isolation scope**: `ctx.reflect.provide(name, value)` throws if the same service name is already provided or declared as an accessor in the same isolation scope.
- **Effect teardown is failure-collecting**: effect disposers still run in strict reverse order after a synchronous throw or rejected promise; one failure is rethrown and multiple failures are reported as an `AggregateError` after cleanup completes.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
