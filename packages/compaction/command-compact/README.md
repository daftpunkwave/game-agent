---
description: "Human-facing /compact slash command plugin registering an argument-free manual compaction command over ctx.commands and ctx.compaction."
kind: "package-reference"
---

# @game-agent/command-compact

English | [中文](README.zh.md)

## Summary

`@game-agent/command-compact` registers the human-facing `/compact` command on `ctx.commands` (`definitionId: '@game-agent/command-compact'`), delegating argument-free manual compaction requests to `ctx.compaction.compactNow`. It translates expected `ManualCompactionError` codes (`busy`, `cancelled`, `changed`, `summary`, `commit`, `persistence`) into readable `CommandResult` error messages and tracks active command promises so plugin disposal waits for in-flight compactions to settle. This package injects both `commands` and `compaction` and accepts no configuration or command arguments.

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

Mount `command-compact` in profiles that include `@game-agent/commands` and a `ctx.compaction` provider so operators and UI clients can compact an idle session on demand via `/compact`.

<a id="when-to-choose-it"></a>
### When to choose it

Choose `@game-agent/command-compact` whenever a user-facing command surface (CLI, Web, or RPC) needs explicit `/compact` support without coupling to a specific compaction backend. Programmatic callers that run compaction from code without slash commands should call `ctx.compaction.compactNow` directly.

<a id="minimal-configuration"></a>
### Minimal configuration

Mount in `game-agent.patch.yml`; [`src/index.ts`](src/index.ts) declares `inject = ['commands', 'compaction']` and accepts no `Config` fields:

```yaml
- id: command-compact
  name: '@game-agent/command-compact'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

<a id="design-concept"></a>
### Design concept

In `src/index.ts`, `apply(ctx)` maintains a `Set<Promise<CommandResult>>` of active invocations and registers `'compact'` inside a `ctx.effect` whose cleanup yields `Promise.allSettled(active)` before unregistering the command (LIFO teardown blocks new entries while in-flight requests drain). `executeCompact` rejects non-empty `invocation.rawInput` with `Usage: /compact (no arguments)`, calls `ctx.compaction.compactNow(invocation.agent, invocation.signal, invocation.commandId)`, reports either `No compactable history yet.` or `Compacted N history items (~M tokens).` (`sourceEventSeq: result.summarySeq`), and maps `ManualCompactionError` codes into human-facing `CommandResult` errors.

<a id="source-map"></a>
### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name`, `inject`, `apply`), `/compact` handler, and `ManualCompactionError` mapping |
| [`locale/en.json`](locale/en.json) | English command metadata (`meta.title`) |
| [`locale/zh.json`](locale/zh.json) | Simplified Chinese command metadata (`meta.title`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/compaction`](../compaction/README.md) — defines `compactNow`, `ManualCompactionError`, and `ManualCompactAgentContext`.
- [`@game-agent/compaction-basic`](../compaction-basic/README.md) — default `ctx.compaction` provider handling `/compact`.
- [`@game-agent/commands`](../../interaction/commands/README.md) — command registry (`ctx.commands`) and `CommandResult` lifecycle.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `ctx.compaction.compactNow`, which replaces older conversation turns with a checkpoint when the active compaction backend succeeds; `/compact` itself returns a human-only `CommandResult` and adds no model tools or prompt text.

#### KV Cache effect

This package constructs no model requests directly; any KV Cache shift from a manual `/compact` invocation is determined entirely by the mounted `ctx.compaction` provider.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts):

- `/compact` rejects any arguments (`Usage: /compact (no arguments)`) and does not support custom retention counts, ranges, or instructions.
- Running `/compact` while the agent is busy, has queued waking work, or holds an open compaction returns `busy`; the command cannot interrupt an active turn.
- Errors other than `ManualCompactionError` and aborted `invocation.signal` are rethrown rather than converted into a `CommandResult` error message.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
