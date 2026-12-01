---
description: "The ptc-runtime package group: abstract Programmatic Tool Calling execution seam (ctx.ptcRuntime) and its isolated Node subprocess provider (ptc-runtime-node)."
kind: "package-group"
---

# ptc-runtime/ — Programmatic Tool Calling Runtime

English | [中文](README.zh.md)

## Summary

The `ptc-runtime/` group executes model-written TypeScript programs against host-provided async binding namespaces for Programmatic Tool Calling (PTC). `@game-agent/ptc-runtime` defines the abstract `ctx.ptcRuntime` seam, lossless JSON value/image contracts, and structured failure taxonomy, while `@game-agent/ptc-runtime-node` implements isolated Node subprocess execution with per-call, REPL, scoped REPL, and VM Script modes. Choose this group when running `@game-agent/tool-executor-ptc` (`run_code`). Runtimes know nothing about sessions or tool registries directly; consumers supply bindings and handle result presentation.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Two packages split the PTC execution seam from its concrete Node subprocess provider:

| Package | Service / Key | Role |
|---|---|---|
| [`ptc-runtime/`](ptc-runtime/README.md) | `ctx.ptcRuntime` (`PtcRuntime`) | Abstract PTC seam, binding/error contracts, `PtcImage`, `PtcInspectableValue`, and `PtcRunResult` taxonomy |
| [`ptc-runtime-node/`](ptc-runtime-node/README.md) | `NodePtcRuntime` | Sandboxed Node child-process runtime supporting `per-call`, `persistent-in-memory`, and `vm-script` modes |

<a id="related-documentation"></a>
## Related documentation

- [Execution and Sandbox subsystem](../../docs/subsystems/execution-and-sandbox.md) — covers `ctx.ptcRuntime`, `ctx.sandbox`, `ctx.sandboxPolicy`, and `ctx.subprocess`.
- [Core Subsystem](../../docs/subsystems/core.md) — explains `@game-agent/tool-executor-ptc`, the primary consumer of `ctx.ptcRuntime`.

<a id="dev-note"></a>
## Dev Note

None.
