---
description: "The native package group: low-level FFI and OS helpers for Landlock locating and POSIX flock locking."
kind: "package-group"
---

# native/ — Native OS Helpers

English | [中文](README.zh.md)

## Summary

The `native` group isolates platform-specific native bindings and OS binary probes behind small testable libraries. It currently contains [`@game-agent/native-system`](system/README.md), which locates and probes the Linux Landlock sandbox runner via `koffi`/child processes and provides non-blocking POSIX `flock` primitives for filesystem lock callers.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

One direct library lives under `packages/native/`:

| Package | Role |
|---|---|
| [`system/`](system/README.md) | `@game-agent/native-system` — Linux Landlock launcher locator (`./landlock-run`) and POSIX exclusive `flock` (`./flock`) |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`sandbox/`](../sandbox/README.md) — local sandbox backend consuming `./landlock-run`.
- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — OS containment overview.

<a id="dev-note"></a>
## Dev Note

None.
