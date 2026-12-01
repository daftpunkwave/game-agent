---
description: "Scoped human slash-command registry (ctx.commands) with built-in command token resolution and Remote exposure."
kind: "package-reference"
---

# @game-agent/commands

English | [中文](README.zh.md)

## Summary

`@game-agent/commands` provides `CommandRuntime` (`ctx.commands`), a plugin-owned registry for interactive human slash commands such as `/compact`, `/goal`, and `/feedback`. Commands support global or agent-scoped registration via `@game-agent/scope`, file attachment receipt resolution (`registerFileReceiptResolver`), built-in command token matching (`./builtin`), and Typert remote execution (`./typert`, `./remote`).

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

### When to choose it

Mount `@game-agent/commands` whenever human-facing UIs or command packages (`command-compact`, `command-goal`, `command-feedback`) register or invoke slash commands. Use `@game-agent/tools` instead for model-callable tools.

### Minimal configuration

`@game-agent/commands` exports `CommandRuntime` (`name = 'commands'`, `inject = []`) and accepts no `Config` fields (`config: {}`):

```ts
import CommandRuntime from '@game-agent/commands'

ctx.plugin(CommandRuntime)
```

See [`src/index.ts`](src/index.ts) for `register`, `list`, `find`, `execute`, and `parseCommand`, and [`src/builtin.ts`](src/builtin.ts) for built-in token mappings (`./builtin`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Registrations live in scoped layers tied to `ctx.effect` so agent-specific commands shadow or unregister cleanly without manual cleanup, emitting a payload-free `commands/change` notification at every commit point. Separating `./types` and `./builtin` lets UI clients validate and display slash commands without importing host execution code.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `CommandRuntime` (`ctx.commands`), `parseCommand`, scoped registration and execution |
| [`src/builtin.ts`](src/builtin.ts) | `BuiltinCommandName`, `builtinCommandTokens`, and `resolveCommand` (`./builtin`) |
| [`src/types.ts`](src/types.ts) | Wire-safe `CommandDescriptor`, `CommandResult`, and `commands/change` event declaration |
| [`src/brand.ts`](src/brand.ts) | Branded `CommandDefinitionId` and `CommandId` constructors |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of human interaction seams.
- [`@game-agent/scope`](../../core/scope/README.md) — scoped layer isolation used by command registrations.
- [`@game-agent/command-goal`](../../goal/command-goal/README.md) — example slash-command plugin registering through `ctx.commands`.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/commands` dispatches explicit human-invoked slash commands rather than exposing model-callable tools or system prompt sections.

#### KV Cache effect

This package registers no model-visible tool schemas or prompt sections, so it has no direct KV Cache impact unless an invoked command explicitly appends messages.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Command resolution and receipt handling follow explicit host assumptions:

- Only mounted plugins appear in `list()`; built-in tokens in `./builtin` describe known first-party packages without mounting them automatically.
- File attachments submitted with commands require an active file-receipt resolver (`registerFileReceiptResolver`).

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
