---
description: "The util package group: 22 foundational libraries for atomic writes, injected ports, time, errors, HTTP proxy, native commands, retention, search, and value helpers under packages/util/."
kind: "package-group"
---

# util/ — Shared Runtime & Host Utilities

English | [中文](README.zh.md)

## Summary

The `util` package group provides 22 foundational libraries shared across **game-agent** runtime, protocol, cognition, host, and client packages. Each package exposes plain TypeScript functions, classes, or type declarations with no kernel plugin surface. Under `pnpm check:boundaries`, `util` packages may depend only on `util` and `kernel`, keeping low-level primitives (errors, ports, atomic I/O, bounded retention, time, search, and value helpers) decoupled from services and transport adapters. Open any subpackage below for its entry point, invariants, and constraints.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

These 22 pure library packages separate platform-neutral data structures, I/O safety, OS integration, and browser-safe helpers.

| Package | Kind | Role |
|---|---|---|
| [`atomic-write/`](atomic-write/README.md) | `package-library` | Atomic temp-plus-rename file replacement (`writeFileAtomic`) and cross-process writer lock (`withFileLock`) |
| [`brand/`](brand/README.md) | `package-library` | Duplicate-install-safe nominal types (`Branded`, `BrandedNumber`) and cast helpers |
| [`chunked-list/`](chunked-list/README.md) | `package-library` | Persistent append-only 64-item chunked lists with Zod checkpoint validation |
| [`code-language/`](code-language/README.md) | `package-library` | Extension-to-language table (`languageForPath`, `readLangHintForPath`) for Client preview and Host read hints |
| [`crypto/`](crypto/README.md) | `package-library` | Browser- and HTTP-safe `randomUUID()` via `crypto.getRandomValues` and chunked `bytesToBase64` |
| [`deque/`](deque/README.md) | `package-library` | Circular `Deque<T>` with amortized constant-time end operations and bounded storage shrinking |
| [`error/`](error/README.md) | `package-library` | Dependency-free `GameAgentError` base class with a stable machine-routable `code` and `cause` |
| [`file-drag/`](file-drag/README.md) | `package-library` | Export filename sanitization (`resolveDragFileName`), drag token constant, and native drag contracts |
| [`home-paths/`](home-paths/README.md) | `package-library` | `$GAME_AGENT_HOME` and `$GAME_AGENT_AGENTS_HOME` resolution, XDG categories, symbolic labels, and `canonicalizeWatchPath` |
| [`http-proxy/`](http-proxy/README.md) | `package-library` | Outbound proxy policy resolution and global `undici` dispatcher installation |
| [`launch-environment/`](launch-environment/README.md) | `package-library` | Immutable layered launch environment snapshot (`process`, `project-env`, `user-env`) and SSH detection |
| [`lazy-require/`](lazy-require/README.md) | `package-library` | Caller-relative `createLazyRequire` caching successful CommonJS loads while retrying failures |
| [`native-command/`](native-command/README.md) | `package-library` | Shell-free `execFile` runner, OS path/text openers, file associations, XDG entries, and WSL handoff |
| [`output-retention/`](output-retention/README.md) | `package-library` | Bounded `ItemRetainer` and UTF-8-safe `TextRetainer` with exact omission metadata and notice formatters |
| [`package-manifest/`](package-manifest/README.md) | `package-library` | Shared TypeScript declarations for `package.json` `gameAgent` metadata and client module manifests |
| [`ports/`](ports/README.md) | `package-library` | Side-effect ports (`Clock`, `Rng`, `IdSource`) with system and deterministic test implementations |
| [`ripgrep/`](ripgrep/README.md) | `package-library` | Packaged `@vscode/ripgrep` resolution, `--no-config` spawn helper, and streaming `readRipgrepLines` |
| [`text-search/`](text-search/README.md) | `package-library` | Multilingual, diacritic- and width-insensitive `TextSearchIndex` combining word-start fuzzy and substring tiers |
| [`time/`](time/README.md) | `package-library` | Strict RFC 3339 instant/IANA zone parsing, `Duration`, and bounded `Cron` / `RRule` recurrence arithmetic |
| [`timeout/`](timeout/README.md) | `package-library` | Timeout clamping, `deadline`, `idleWatchdog`, and `TimeoutReason` classification via `AbortSignal` |
| [`values/`](values/README.md) | `package-library` | Lossless JSON validation/snapshotting, `deepFreeze`, `WeakMapWithValues`, and streaming `PartialArguments` |
| [`workspace-path/`](workspace-path/README.md) | `package-library` | Browser-safe POSIX/Windows workspace path helpers, `game-agent-resource://file/…` URIs, and media URLs |

<a id="related-documentation"></a>
## Related documentation

- [Workspace Packages](../../packages/README.md) — group index and layer dependency matrix (`util` may depend only on `util` and `kernel`).
- [Testing policy](../../docs/testing.md) — how `@game-agent/ports` enables deterministic tests and simulations.
- [Architecture](../../docs/architecture.md) — where shared ports, gateways, and cognition layers consume these primitives.

<a id="dev-note"></a>
## Dev Note

None.
