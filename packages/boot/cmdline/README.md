---
description: "Handoff library delivering unparsed launcher trailing arguments, exit callbacks, and ready signals to booted kernel apps via ctx.cmdlineArgs."
kind: "package-library"
---

# @game-agent/cmdline

English | [中文](README.zh.md)

## Summary

`@game-agent/cmdline` defines the launcher-to-app command-line handoff (`ctx.cmdlineArgs`, `ctx.appExit`, `ctx.appReady`) and helper utilities (`provideCmdline`, `parseCmdline`, `exitOnStdinEnd`). A CLI launcher parses only its own flags (`--profile`, `--patch`, `--dump-config*`) and hands trailing arguments verbatim to booted plugins so each app owns its own option grammar and help text.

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

Use `@game-agent/cmdline` in launchers (`apps/cli`, `@game-agent/app-boot`) that invoke `provideCmdline` before booting the loader tree, or in app plugins that inject `cmdlineArgs`, `appExit`, or `appReady` and parse app-specific flags via `parseCmdline`. It is a library with no self-mounted kernel plugin row.

### Entry point

Provide or consume the context bindings declared in [`src/index.ts`](src/index.ts):

```ts
import { parseCmdline, provideCmdline } from '@game-agent/cmdline'

provideCmdline(ctx, { args: trailingArgv, exit: requestExit, ready: readySignal })
const parsed = parseCmdline(ctx.cmdlineArgs.get(), command)
```

Plugins read `ctx.cmdlineArgs.get()` for raw `argv` tokens, trigger bounded shutdown through `ctx.appExit(code)` after tree disposal, and subscribe via `ctx.appReady.onReady(...)` for post-startup work.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

By deferring app-flag parsing past profile resolution, any plugin in a booted tree can register its own `commander` commands or expose parsed values in lazily evaluated `!!js` YAML config without hardcoding app flags in the launcher. `provideCmdline` installs `cmdlineArgs`, `appExit`, and `appReady` onto the kernel `Context`, while `exitOnStdinEnd` handles graceful shutdown when interactive streams close.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `CmdlineArgs`, `AppExit`, `AppReady`, `provideCmdline`, `parseCmdline`, and `exitOnStdinEnd` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`boot/`](../README.md) — group overview covering app launchers and booters.
- [`@game-agent/app-boot`](../app-boot/README.md) — boots profiles that consume `cmdlineArgs`.
- [`@game-agent/cli`](../../../apps/cli/README.md) — CLI entrypoint forwarding trailing flags after launcher options.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/cmdline` only passes CLI arguments and startup/exit handles between launchers and kernel plugins without altering model prompts or tools.

#### KV Cache effect

This library never enters model prompts or tool catalogs, so it has no effect on KV Cache reuse.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Current boundaries assume a launcher sets up the context before plugins read it:

- `cmdlineArgs`, `appExit`, and `appReady` are optional on `Context`; direct tests or non-launcher hosts that omit `provideCmdline` must handle `undefined` explicitly.
- Assumes Commander-compatible flag definitions when using `parseCmdline`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
