---
description: "The kernel package group: reactive Context microkernel, small utilities, declarative Schema, YAML include, plugin loader, HMR, console logger, and fiber-scoped timers under packages/kernel/."
kind: "package-group"
---

# kernel/ — Reactive Microkernel & Plugin Loader

English | [中文](README.zh.md)

## Summary

The `kernel` package group implements the in-repo reactive microkernel that composes **game-agent** services, plugins, configuration schemas, and hot reloads. `@game-agent/kernel`, `@game-agent/kit`, and `@game-agent/schema` provide the core library foundation (`Context`, `Service`, fibers, typed `Events`, reversible `ctx.effect()` scopes, and `Schema` validation). `@game-agent/kernel-loader`, `@game-agent/kernel-include`, `@game-agent/kernel-group`, `@game-agent/kernel-hmr`, `@game-agent/kernel-logger-console`, and `@game-agent/kernel-timer` provide declarative entry trees, YAML `$include`/patch overlays, hot module replacement, console logging, and fiber-bound timers.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These nine packages separate the core microkernel libraries from the loader, configuration, and runtime service plugins.

| Package | Kind | Role |
|---|---|---|
| [`kernel/`](kernel/README.md) | `package-library` | `Context`, `Service`, fibers, `inject`, typed `Events`, and `ctx.effect()` scopes |
| [`kit/`](kit/README.md) | `package-library` | `compareCodeUnits`, binary/clone/deepEqual helpers, `Time`, and `Volatile` snapshots |
| [`schema/`](schema/README.md) | `package-library` | Declarative `Schema` validation, defaults, `volatile()` refs, and schema metadata |
| [`group/`](group/README.md) | `package-reference` | `Group` plugin mounting nested loader entry lists |
| [`loader/`](loader/README.md) | `package-reference` | `ctx.loader` (`Loader`) entry trees, context patching, volatile updates, and isolation |
| [`include/`](include/README.md) | `package-reference` | `Include` YAML `$include`, overlay patches, `!!js` AST nodes, and atomic writes |
| [`hmr/`](hmr/README.md) | `package-reference` | `ctx.hmr` (`Hmr`) development-time module reload and dependency rollback |
| [`logger-console/`](logger-console/README.md) | `package-reference` | `ConsoleExporter` formatted console exporter for Node.js and browser loggers |
| [`timer/`](timer/README.md) | `package-reference` | `ctx.timer` (`TimerService`) fiber-scoped `timeout`, `interval`, `throttle`, and `debounce` |

<a id="related-documentation"></a>
## Related documentation

- [Kernel Subsystem](../../docs/subsystems/kernel.md) — subsystem overview and key lifecycle guarantees.
- [Kernel Primer](../../docs/kernel-primer.md) — plugin authoring patterns, `Service`, `inject`, and `ctx.effect`.
- [Workspace Packages](../../packages/README.md) — repository dependency rules (`kernel` may depend only on `kernel`).

<a id="dev-note"></a>
## Dev Note

None.
