# Kernel Subsystem

English | [中文](kernel.zh.md)

The in-repo `packages/kernel/` group provides the reactive microkernel runtime that composes **game-agent** services, plugins, schemas, and profile reloads. See [Kernel primer](../kernel-primer.md) for authoring patterns.

## Packages

| Directory | Package | Responsibility |
|---|---|---|
| [`kernel`](../../packages/kernel/kernel/README.md) | `@game-agent/kernel` | `Context`, `Service` base class, plugin fibers, `inject`, typed `Events` dispatch (`serial`/`parallel`/`bail`/`waterfall`), `ctx.effect(...)` reversible resource scopes |
| [`kit`](../../packages/kernel/kit/README.md) | `@game-agent/kit` | Small kernel helpers (`compareCodeUnits`, binary/clone/equality utilities, `Volatile` snapshots) |
| [`schema`](../../packages/kernel/schema/README.md) | `@game-agent/schema` | Declarative `Schema` validation, defaults, volatile refs, and JSON Schema descriptions for plugin `Config` |
| [`group`](../../packages/kernel/group/README.md) | `@game-agent/kernel-group` | Groups related plugin entries in loader configurations |
| [`loader`](../../packages/kernel/loader/README.md) | `@game-agent/kernel-loader` | Loads, patches, reconciles, and disposes plugins from declarative entry trees (`ctx.loader`) |
| [`include`](../../packages/kernel/include/README.md) | `@game-agent/kernel-include` | YAML `$include`, overlay patches, and `!!js` expression AST (`parseEntryYaml`, `stringifyEntryYaml`) |
| [`hmr`](../../packages/kernel/hmr/README.md) | `@game-agent/kernel-hmr` | Development-time hot module reload coordination (`ctx.hmr`, `hmr/change`, `hmr/reload`) |
| [`logger-console`](../../packages/kernel/logger-console/README.md) | `@game-agent/kernel-logger-console` | Formatted console exporter (`ConsoleExporter`) for kernel loggers |
| [`timer`](../../packages/kernel/timer/README.md) | `@game-agent/kernel-timer` | Fiber-scoped timers (`ctx.setTimeout`, `ctx.setInterval`) released automatically on unload |

## Key guarantees

- **Automatic resource release**: Services and plugins register side effects, listeners, timers, and sub-registrations via `ctx.effect`, so unplugging or hot-reloading a plugin tears down every resource cleanly in reverse order.
- **Explicit dependency injection**: Services declare `static inject = [...]` so the kernel starts fibers only once required peer services are ready and cascades partial disposal cleanly when an upstream service stops.
