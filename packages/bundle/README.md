---
description: "The bundle package group: declarative game-agent.patch.yml profile layers (base, headless, host-app, sdk-app, sdk-minimal) composed by game-agent --profile."
kind: "package-group"
---

# bundle/ — Declarative Profile Bundles

English | [中文](README.zh.md)

## Summary

The `bundle` package group ships declarative profile layers whose `package.json` manifests declare `gameAgent.bundle.patch`. `@game-agent/base` provides the shared 80-row core stack over an empty profile root, while `@game-agent/headless` layers on top of `@game-agent/base` to deliver one-shot direct `Agent` execution without a Web or HTTP host, `@game-agent/host-app` runs a long-lived host that remote clients reach with a launch token, and `@game-agent/sdk-app` and `@game-agent/sdk-minimal` serve SDK clients over stdio JSON-RPC. Users select bundles through `gameAgent.profile.bundles` in `$GAME_AGENT_HOME/profiles/<name>/package.json` and boot with `game-agent --profile <name>` or `--from-default-profile`. Profile discovery, module resolution, and patch composition live in `@game-agent/app-boot`.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Five workspace bundles live under `packages/bundle/`, each declaring `./game-agent.patch.yml` as its `gameAgent.bundle.patch`.

| Package | Kind | Role |
|---|---|---|
| [`base/`](base/README.md) | `package-bundle` | Shared 80-row core profile layer (kernel services, tools, storage, LLM, compaction, sandbox, and subagents) |
| [`headless/`](headless/README.md) | `package-bundle` | One-shot CLI task bundle (`headless-startup` + `headless-runner`) layered over `@game-agent/base` |
| [`host-app/`](host-app/README.md) | `package-bundle` | Long-lived host over `@game-agent/base`: loopback listener, launch-token access, remote session API, printed and saved access URL (`game-agent --profile host`) |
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
