---
description: Process bootstrap, profile composition, layered .env loading, startup audit, and config schema library.
kind: package-library
---

# @game-agent/app-boot

English | [中文](README.zh.md)

## Summary

`@game-agent/app-boot` is the shared startup library powering the CLI and daemon launchers. It resolves profile directories and bundles, layers `.env` configuration, composes base and overlay `game-agent.patch.yml` entries, audits required startup services, installs fail-loud fatal handlers, and introspects live plugin `Config` schemas. It also installs runtime package resolution hooks (`PluginPackages`) and compatibility enforcement for installed plugins.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>

## Use this package

### When to use it

Use `@game-agent/app-boot` when building a host entrypoint (CLI binary, headless runner, or desktop daemon) that needs standard profile composition, runtime module resolution overrides, fail-loud startup diagnostics, or JSON-compatible config schema extraction. Application plugins inside a running tree normally inject `ctx.profileContext` or `ctx.pluginPackages` rather than calling `boot()` again.

### Entry point

Import bootstrap APIs from the root package entry or the worker bootstrap subpath:

```ts
import {
  boot,
  PROFILE_TEMPLATES,
  initProfile,
  generateConfigSchema,
} from '@game-agent/app-boot'
```

### Public API

`@game-agent/app-boot` augments `Context` (`ctx.gameAgentHomePath`, `ctx.gameAgentPath`, `ctx.profileContext`, `ctx.pluginPackages`) and emits `'app-boot/config-reload'` alongside these primary exports:

| Symbol Group | Representative Exports | Source |
|---|---|---|
| Process boot & guards | `boot`, `installFailLoud` (`FAIL_LOUD_RELEASE_TIMEOUT_MS = 2000`), `mountRootInclude`, `auditStartupEntries`, `StartupError` | [index.ts](src/index.ts) |
| Layered env & config dump | `resolveConfigPath`, `loadEnv`, `loadLayeredEnv`, `renderConfigDump`, `loadOptionalPatches`, `loadOverlayPatches` | [index.ts](src/index.ts) |
| Profile lifecycle | `PROFILE_TEMPLATES` (`web`, `headless`, `host`, `sdk`, `sdk-minimal`), `PROFILES_DIR`, `PROFILE_PATCH_FILENAME`, `initProfile`, `loadProfile`, `loadProfileDirectory`, `composeEntries`, `recomposeProfile`, `reconcileProfilePatches`, `sanitizeProfile` | [profile.ts](src/profile.ts) |
| Plugin packages & compatibility | `PluginPackages`, `createRuntimeResolution`, `readProfilePlugins`, `reconcileProfilePlugins`, `writeProfileBundles`, `evaluatePluginCompatibility`, `readProfileCompatibility`, `setProfileVersionExemption`, `readPluginMeta`, `resolvePluginResource`, `assertBundlePlatform` | [service.ts](src/profile-resolution/service.ts) |
| Schema export & context | `generateConfigSchema`, `ProfileContext` | [config-schema/index.ts](src/config-schema/index.ts) |

-----

<a id="understand-the-implementation"></a>

## Understand the implementation

<details>
<summary>Architecture and source map</summary>

### Design concept

`boot()` sets up layered environment files, selects or resolves the profile tree under `$GAME_AGENT_HOME/profiles/<name>/game-agent.patch.yml`, hooks runtime package resolution via `createRuntimeResolution()` so user-installed profile plugins load consistently across workers, and mounts the kernel `include` root tree with optional overlay patches. Startup verification checks `requiredStartupEntryIds` (`agent-loop`, `tool-executor-native`, `tool-executor-ptc`, `webserver`, `web-runtime`, `modules`, `connection`, `headless-runner`, `acp`, `sdk-jsonrpc-server`) and surfaces concise `StartupError` diagnostics if a mandatory entry fails or drops from the tree.

### Source map

| File | Responsibility |
|---|---|
| [index.ts](src/index.ts) | Implements `boot()`, `auditStartupEntries()`, `installFailLoud()`, env/patch loaders, and public re-exports |
| [profile.ts](src/profile.ts) | Manages profile initialization, patch reading/merging, entry composition, and sanitization |
| [profile-context.ts](src/profile-context.ts) | Exposes active profile metadata and paths via `ctx.profileContext` |
| [profile-templates.ts](src/profile-templates.ts) | Defines starter templates for `web`, `headless`, `host`, `sdk`, and `sdk-minimal` profiles |
| [service.ts](src/profile-resolution/service.ts) | Implements `PluginPackages` (`ctx.pluginPackages`), runtime bundle resolution, and compatibility state |
| [config-schema/index.ts](src/config-schema/index.ts) | Generates unified plugin configuration schemas via `@game-agent/schema` |

</details>

-----

<a id="further-exploration"></a>

## Further exploration

- [`@game-agent/cmdline`](../cmdline/README.md): CLI argument parsing paired with `boot()`.
- [`@game-agent/config-editor`](../config-editor/README.md): Writes validated profile edits using `reconcileProfilePatches`.
- [`@game-agent/loader`](../../kernel/loader/README.md): Underlying kernel configuration loader mounted by `mountRootInclude`.
- [Kernel Subsystem](../../../docs/subsystems/kernel.md): How kernel scopes, loaders, and plugin entries compose.

-----

<a id="model-experience"></a>

## Model Experience

None, as `@game-agent/app-boot` runs before and around the plugin host to resolve profiles, packages, and environment configuration without modifying LLM prompts or tool catalogs.

#### KV Cache effect

Profile bootstrapping produces static runtime configuration prior to session turns and creates zero direct KV cache churn.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Because `app-boot` orchestrates Node module resolution and uncaught process termination at process startup, several operations impose host-process constraints.

- `generateConfigSchema()` imports workspace and plugin modules directly in-process and evaluates `Config` getters/factories (which must be trusted code), and cannot run concurrently with another active runtime-resolution hook.
- `installFailLoud()` binds process-global `uncaughtException` and `unhandledRejection` handlers designed for standalone daemon/CLI processes, capping release cleanup at `FAIL_LOUD_RELEASE_TIMEOUT_MS` (`2000` ms) before exiting fatally.
- `PluginPackages.replace()` rejects moved packages or remapped installation locations with `ResolutionRestartRequired` (`package-moved`), requiring a process restart rather than hot-swapping module resolution roots live.

<a id="dev-note"></a>

### Dev Note

<details>
<summary>Developer notes</summary>

None.

</details>
