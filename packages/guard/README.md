---
description: "The guard package group: advisory repeat-tool-call reminders and cooperative per-tool timeout enforcement."
kind: "package-group"
---

# guard/ — Agent Tool-Call Guards

English | [中文](README.zh.md)

## Summary

The `guard/` package group provides opt-in kernel plugins that bound tool-execution failure modes inside an agent loop without modifying individual tool implementations. One plugin detects consecutive identical model-direct tool calls and prepends escalating reminder contexts, while the other wraps `tools/execute` to enforce each tool's declared `timeoutMs` budget cooperatively via `AbortSignal`. Neither plugin persists durable state or replaces downstream security boundaries; each attaches scoped listeners through `Context` and cleans up on fiber disposal.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Each package under `packages/guard/` exports a kernel function plugin targeting a distinct tool-lifecycle hook:

| Package | Plugin Name | Role |
|---|---|---|
| [`repeat-tool-reminder/`](repeat-tool-reminder/README.md) | `repeat-tool-reminder` | Detects consecutive identical model-direct calls per agent and prepends notice reminders on `tools/post-execute` |
| [`timeout-policy/`](timeout-policy/README.md) | `timeout-policy` | Arms per-tool `timeoutMs` deadlines on `exec.signal` during `tools/execute` and maps expiry to `TOOL_TIMEOUT` |

<a id="related-documentation"></a>
## Related documentation

- [LLM subsystem](../../docs/subsystems/llm.md) — model adapters, retry policies, credentials, and guard composition in the agent loop.
- [Core subsystem](../../docs/subsystems/core.md) — tool registry execution hooks (`tools/execute`, `tools/post-execute`) and agent step lifecycle (`agent/pre-step`).
- [Kernel primer](../../docs/kernel-primer.md) — function plugins, `inject` dependencies, and waterfall event listeners.

<a id="dev-note"></a>
## Dev Note

None.
