---
description: Provides Typert RPC control over interactive shell terminals, screen reads, retention, and attachment.
kind: package-reference
---

# Terminal Controller

English | [中文](README.zh.md)

## Summary

`@game-agent/api-terminal-controller` registers `TerminalController` (`ctx.terminalController`) with dependencies on `subprocess`, `sandboxPolicy`, `workingDirectory`, and `typert`, enforcing `maxTerminals` and resolving platform shells cleanly.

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

Mount `TerminalController` with optional shell candidate overrides and capacity limits to expose terminal session RPCs to UI or SDK clients.

```ts
import * as terminalController from '@game-agent/api-terminal-controller'

app.plugin(terminalController, {
  maxTerminals: 8,
  shellCandidates: ['zsh', 'bash', 'fish', 'pwsh', 'powershell', 'cmd'],
})
```

### Key Exports and Services

- `TerminalController` (`ctx.terminalController`, namespace `'terminal'`): Exposes `environment`, `shells`, `list`, `create`, `openForAgent`, `readScreen`, `inspectActivity`, `retain`, `attach`, `rename`, and `close`.
- `Config`: Configures `{ shell?: { path, name, args }, shellCandidates?: string[], maxTerminals?: number }` (default `maxTerminals = 8`).
- `./types`: Shared terminal descriptor, screen snapshot, activity, and resize contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Source layout</summary>

Shell discovery, terminal screen buffering, retention timers, agent-scoped opening, and stream bridging are separated across modular files in [src/](src/).

- [src/index.ts](src/index.ts): Plugin setup, config schema, and `TerminalController` service registration.
- [src/terminal.ts](src/terminal.ts): Terminal lifecycle management and capacity enforcement.
- [src/shells.ts](src/shells.ts): Host shell discovery and candidate resolution.
- [src/screen.ts](src/screen.ts): Screen buffer capture and inspection helpers.
- [src/retention.ts](src/retention.ts): Idle retention and cleanup scheduling.
- [src/stream.ts](src/stream.ts): Output stream wiring for attached clients.
- [src/agent.ts](src/agent.ts): Agent-owned terminal opening (`openForAgent`).
- [src/types.ts](src/types.ts): Terminal controller RPC types.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [API Package Group](../README.md) — overview of controller and gateway packages.
- [Execution & Sandbox Subsystem](../../../docs/subsystems/execution-and-sandbox.md) — sandbox and shell integration details.

-----

<a id="model-experience"></a>
## Model Experience

#### What the model sees

When agent tools inspect or open terminals via `openForAgent`, the model observes sanitized command output and exit activity rather than raw PTY control sequences.

#### KV Cache effect

This controller manages process state outside the prompt context and adds no fixed tokens to the KV cache.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Active terminal count is capped by `maxTerminals` (default `8`) per runtime instance.
- Interactive shell availability depends on binaries present in `shellCandidates` on the host operating system.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

See [docs/subsystems/execution-and-sandbox.md](../../../docs/subsystems/execution-and-sandbox.md) and [packages/api/README.md](../README.md) for sandbox and Typert integration details.

</details>
