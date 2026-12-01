---
description: Application host loop, CLI bootstrap, profile composition, live config editing, and HMR for game-agent.
kind: package-group
---

# boot

English | [中文](README.zh.md)

## Summary

The `boot` package group covers process startup, profile resolution, CLI wiring, runtime scheduling, and live plugin maintenance. `@game-agent/app-boot` resolves profiles, loads layered environment variables, compiles configuration schemas, and mounts the kernel loader tree, while `@game-agent/cmdline` bridges `commander` invocations and stdin shutdown hooks. At runtime, `@game-agent/app` hosts active agent schedulers, `@game-agent/config-editor` persists locked YAML profile edits, and `@game-agent/hmr` reloads local plugins in place.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>

## Packages

| Package | Role | Entry |
|---|---|---|
| [`@game-agent/app`](app/README.md) | `GameAgentHost` service, `AgentScheduler` loop, and `createAppContext` factory | [app](app/README.md) |
| [`@game-agent/app-boot`](app-boot/README.md) | Profile resolution, layered `.env` loading, startup audit, and config schema generation | [app-boot](app-boot/README.md) |
| [`@game-agent/cmdline`](cmdline/README.md) | Command-line injection (`ctx.cmdlineArgs`), ready/exit callbacks, and stdin-EOF exit hook | [cmdline](cmdline/README.md) |
| [`@game-agent/config-editor`](config-editor/README.md) | File-locked YAML profile editing with patch reconciliation and automatic rollback | [config-editor](config-editor/README.md) |
| [`@game-agent/hmr`](hmr/README.md) | File-watcher hot module replacement and workspace plugin reload coordination | [hmr](hmr/README.md) |

-----

<a id="related-documentation"></a>

## Related documentation

- [Package Groups Overview](../README.md)
- [Architecture Overview](../../docs/architecture.md)
- [Kernel Primer](../../docs/kernel-primer.md)

-----

<a id="dev-note"></a>

## Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
