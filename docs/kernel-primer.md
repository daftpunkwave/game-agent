# Kernel Primer

English | [中文](kernel-primer.zh.md)

The `@game-agent/kernel` package group implements **game-agent**'s in-repo plugin microkernel, dependency injection, configuration schemas, YAML loader, includes, groups, timers, logging, and hot module replacement. Read this primer before authoring a new kernel plugin or profile patch.

## Context, plugins, and fibers

Every plugin runs against a `Context` inside its own `Fiber`, which tracks child plugins, event listeners, timers, and `ctx.effect()` cleanup callbacks. When a fiber stops or reloads, the kernel disposes every registered resource automatically.

Two plugin forms are supported:

- **Function plugin**: exports `name`, optional `inject` (array or object of required/optional `ctx` keys), optional `Config` (`Schema`), and `apply(ctx, config)` with no default export.
- **Service plugin**: extends `Service` from `@game-agent/kernel`, calls `super(ctx, 'serviceKey')`, augments `declare module '@game-agent/kernel' { interface Context { serviceKey: MyService } }`, and default-exports the service class (or exports it explicitly when mounted programmatically).

## Services, dependencies, and events

- Declare mandatory service dependencies in `inject` (function plugins) or `@Inject('serviceKey')` (service classes) so the kernel waits until all required providers are active.
- Read optional services through `ctx.get('serviceKey')` rather than relying on `ctx.serviceKey`.
- Register events on `declare module '@game-agent/kernel' { interface Events { ... } }` and listen with `ctx.on(eventName, handler)`, which automatically binds disposal to the current fiber. Waterfall events receive a `next()` callback and must call `next()` to continue the chain unless intentionally short-circuiting.

## Schemas and loader configuration

- [`@game-agent/schema`](../packages/kernel/schema/README.md) validates plugin `Config` objects with defaults, descriptions, unions, and volatile flags.
- [`@game-agent/kernel-loader`](../packages/kernel/loader/README.md) reads tree-based entry configurations (`EntryTree`) and isolates contexts when needed via [`@game-agent/kernel-group`](../packages/kernel/group/README.md).
- [`@game-agent/kernel-include`](../packages/kernel/include/README.md) loads YAML/JSON entry trees and patches, supporting `!!js` expression scalars under plugin `config` and `disabled` fields that evaluate against the owning entry's `ctx` at load time.
- [`@game-agent/kernel-hmr`](../packages/kernel/hmr/README.md) reloads changed workspace modules and configuration trees during development without restarting the process.
