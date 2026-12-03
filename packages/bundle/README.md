---
description: "The bundle package group: declarative game-agent.patch.yml profile layers (base, headless, host-app, web-app, sdk-app, sdk-minimal) composed by game-agent --profile."
kind: "package-group"
---

# bundle/ — Declarative Profile Bundles

English | [中文](README.zh.md)

## Summary

The `bundle` package group ships declarative profile layers whose `package.json` manifests declare `gameAgent.bundle.patch`. `@game-agent/base` provides the shared 86-row core stack over an empty profile root, `@game-agent/headless` layers over it for one-shot CLI execution without HTTP, `@game-agent/host-app` runs a long-lived remote host, `@game-agent/web-app` layers over `host-app` to serve the browser UI, and `@game-agent/sdk-app` and `@game-agent/sdk-minimal` serve SDK clients over stdio JSON-RPC. Users select bundles via `gameAgent.profile.bundles` in `$GAME_AGENT_HOME/profiles/<name>/package.json`; `@game-agent/app-boot` handles discovery and composition.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Six workspace bundles live under `packages/bundle/`, each declaring `./game-agent.patch.yml` as its `gameAgent.bundle.patch`.

| Package | Kind | Role |
|---|---|---|
| [`base/`](base/README.md) | `package-bundle` | Shared 86-row core profile layer (kernel services, tools, storage, LLM, compaction, sandbox, and subagents) |
| [`headless/`](headless/README.md) | `package-bundle` | One-shot CLI task bundle (`headless-startup` + `headless-runner`) layered over `@game-agent/base` |
| [`host-app/`](host-app/README.md) | `package-bundle` | Long-lived host over `@game-agent/base`: loopback listener, launch-token access, remote session API, printed and saved access URL (`game-agent --profile host`) |
| [`web-app/`](web-app/README.md) | `package-bundle` | Browser UI bundle over `@game-agent/host-app`: serves `apps/web/dist`, mounts browser client plugins, and opens the access URL (`game-agent --profile web`) |
| [`sdk-app/`](sdk-app/README.md) | `package-bundle` | SDK profile over `@game-agent/base`: startup plugin plus the stdio JSON-RPC server (`game-agent --profile sdk`) |
| [`sdk-minimal/`](sdk-minimal/README.md) | `package-bundle` | Standalone minimal SDK tree: one Messages API route, persistent shell, image reads, JSONL sessions |

<a id="related-documentation"></a>
## Related documentation

- [API, SDK, Host, Boot, and Bundles](../../docs/subsystems/api-and-sdk.md) — how bundles compose with `app-boot` and `apps/cli`.
- [`apps/cli`](../../apps/cli/README.md) — `--profile`, `--from-default-profile`, `--patch`, and `--dump-config` launcher flags.
- [`@game-agent/app-boot`](../boot/app-boot/README.md) — `PROFILE_TEMPLATES` (`web`, `headless`, `host`, `sdk`, `sdk-minimal`), `loadProfile`, and `composeEntries`.

<a id="dev-note"></a>
## Dev Note

None.
