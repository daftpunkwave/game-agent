---
description: "SDK profile bundle over @game-agent/base: mounts the stdio JSON-RPC server behind a command-line startup plugin so @game-agent/sdk-client can drive game-agent --profile sdk."
kind: "package-bundle"
---

# @game-agent/sdk-app

English | [中文](README.zh.md)

## Summary

`@game-agent/sdk-app` turns `@game-agent/base` into a runtime that an external program drives over stdio JSON-RPC. The shipped `sdk` profile template composes `@game-agent/base` followed by this bundle, and `@game-agent/sdk-client` spawns it as `game-agent --profile sdk`. Its startup plugin parses the command line, publishes readiness only on a successful parse, and ends the process when standard input closes. Stdout belongs to the protocol, so no stdout logger may join this profile.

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

### Using this bundle in a profile

Select `"@game-agent/sdk-app"` after `"@game-agent/base"` in `gameAgent.profile.bundles`, or boot the shipped `sdk` profile directly. A program normally does not start it by hand: `GameAgent` from `@game-agent/sdk-client` spawns it and speaks the protocol.

```json
{
  "name": "game-agent-profile-sdk",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/sdk-app"]
    }
  }
}
```

```sh
pnpm game-agent --profile sdk --help
```

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) layers these rows over `@game-agent/base`:

| Patch target / plugin | Role | Details |
|---|---|---|
| `system-prompt` (override) | Sets coding persona | Sets `personaPrefix` to `"You are a coding agent powered by the {{model}} model."` |
| `sdk-app-startup` (`@game-agent/sdk-app`) | Parses the command line | Injects `cmdlineArgs`; accepts only `--help`; on success binds standard-input EOF to the launcher exit and provides `ctx.sdkAppStartup` |
| `sdk-jsonrpc-server` | Serves the SDK protocol | Injects `sdkAppStartup` and `loader`, so `--help` binds no transport; `maxTokensAsSuccess` reads `GAME_AGENT_MAX_TOKENS_AS_SUCCESS` (default `true`) |
| `hmr` (disabled) | Keeps the process stable | Module reloading is off for a child process owned by its client |
| `action-cards` | Card-kind skill registry | Mounts the shared service; this repository ships no card kinds, so it lists no skills |
| `connection`, `file-upload` | Host-side services | Mount the connection and upload services without starting a web server |
| `workspace`, `schedule`, `tool-schedule` | Workspaces and reminders | `schedule` injects `sdkSessionActivation` so due items reach SDK sessions |
| `time-context`, `tool-ask-user`, `file-reference-local` | Model context and tools | Wall-clock context, the ask-user tool, and local `@file` references |
| `present`, `deliverable-file-references` | Deliverables | The `present` tool records chosen files as `deliverables/presented` events, and the prompt guidance tells the model how to link files and when to call it |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

[`src/index.ts`](src/index.ts) builds a zero-option Commander program named after the configured profile (`config.profile`, default `sdk`) and hands it to `parseCmdline`. The action calls `exitOnStdinEnd` and then provides `SDK_APP_STARTUP_SERVICE` (`sdkAppStartup`). Because the JSON-RPC server row injects that service, Loader activates the server only after a successful parse, and `--help` exits without claiming stdio. The same startup plugin serves `@game-agent/sdk-minimal` with `profile: sdk-minimal`.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | Profile patch over `@game-agent/base` |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch` and exports `.` and `./game-agent.patch.yml` |
| [`src/index.ts`](src/index.ts) | `sdk-app-startup` plugin (`Config`, `SDK_APP_STARTUP_SERVICE`, `apply`) |
| [`locale/`](locale/) | Profile title and description for each supported locale |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/bundle/`](../README.md) — group overview of profile composition bundles.
- [`@game-agent/base`](../base/README.md) — the core bundle required beneath this one.
- [`@game-agent/sdk-minimal`](../sdk-minimal/README.md) — standalone minimal SDK tree that reuses this startup plugin.
- [`@game-agent/sdk-jsonrpc-server`](../../sdk/server/README.md) — the protocol server this bundle mounts.
- [`@game-agent/sdk-client`](../../sdk/client/README.md) — the client that spawns this profile.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/base` plugins and this bundle's `system-prompt` override (`personaPrefix: "You are a coding agent powered by the {{model}} model."`), plus the ask-user and schedule tools and wall-clock context it adds.

#### KV Cache effect

This bundle keeps a fixed single-line `personaPrefix` across turns; prefix caching and compaction behavior belong to `@game-agent/system-prompt`, `@game-agent/agent-loop`, and `@game-agent/compaction-basic`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints reflect the rows this repository ships today.

- **Requires `@game-agent/base`**: the startup plugin needs `cmdlineArgs` and the launcher exit, and the server needs the base agent and session rows.
- **No card kinds**: `action-cards` is mounted but lists no skills because no card kinds ship in this repository.
- **Stdout is reserved**: any plugin that writes to stdout corrupts the JSON-RPC stream.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
