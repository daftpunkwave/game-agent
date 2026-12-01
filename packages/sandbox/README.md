---
description: "The sandbox package group: process-confinement seam, per-session policy resolution, OS runner chains, and Windows ACL restricted-token support."
kind: "package-group"
---

# sandbox/ — Process Confinement and Sandbox Policy

English | [中文](README.zh.md)

## Summary

The `sandbox/` package group provides same-world OS process confinement and shared file-effect policy resolution across `@game-agent/fs` and `@game-agent/shell` tools. `@game-agent/sandbox` defines the `ctx.sandbox` Service Definition, escalation markers, and writable-root helpers; `@game-agent/sandbox-policy` owns `ctx.sandboxPolicy`, per-session `sandbox/mode` overrides, and prompt policy context; `@game-agent/sandbox-local` wraps commands via `bwrap`, `landlock-run`, macOS `sandbox-exec`, or Windows ACL confinement; and `@game-agent/sandbox-windows-acl` implements the Windows `WRITE_RESTRICTED` token library and runner. Confinement restricts file writes while leaving network and process visibility unconfined.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Four packages separate the abstract confinement seam, shared policy resolution, local runner selection, and Windows ACL primitives:

| Package | Kind / Key | Role |
|---|---|---|
| [`sandbox/`](sandbox/README.md) | `ctx.sandbox` | Abstract `SandboxProvider` seam, `SandboxMode` vocabulary, escalation choreography, writable-root helpers, and failure classifiers |
| [`sandbox-policy/`](sandbox-policy/README.md) | `ctx.sandboxPolicy` | Deployment fallback config, per-session `sandbox/mode` projection, extra writable root grants, and `sandbox:policy` context |
| [`sandbox-local/`](sandbox-local/README.md) | `LocalSandboxProvider` (`ctx.sandbox`) | Platform runner chain (`bwrap` → Landlock on Linux, Seatbelt on macOS, Windows ACL on Windows) with fail-closed selection |
| [`sandbox-windows-acl/`](sandbox-windows-acl/README.md) | Library + `./runner` | Windows `WRITE_RESTRICTED` token, capability-SID ACL grants, standalone runner binary entry, and ACL diagnosis skill |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox Subsystem](../../docs/subsystems/execution-and-sandbox.md) — connects sandbox confinement with filesystem, shell, subprocess, and terminal layers.
- [`@game-agent/subprocess`](../subprocess/subprocess/README.md) — consumes `ctx.sandbox.confine()` when spawning restricted child processes.
- [`@game-agent/fs-sandbox`](../fs/fs-sandbox/README.md) — consumes `ctx.sandboxPolicy` and `writableRoots()` for in-process filesystem fencing.
- [Workspace Package Groups](../README.md) — repository group layout and boundaries.

<a id="dev-note"></a>
## Dev Note

None.
