---
description: "Per-session working directory owner (ctx.workingDirectory) validating access over working-directory/access and surfacing cwd changes to models."
kind: "package-reference"
---

# @game-agent/working-directory

English | [中文](README.zh.md)

## Summary

`@game-agent/working-directory` owns each session's active filesystem root via `WorkingDirectoryService` (`ctx.workingDirectory`, `inject = ['fs', 'sessionProjections', 'systemPrompt']`). Relative filesystem/tool paths resolve from it, `set()` / `ensure()` validate directories through the `working-directory/access` waterfall event and `ctx.fs`, and durable changes surface to models via `systemPrompt` and session projections (`./types`).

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

Mount `@game-agent/working-directory` whenever sessions bind to project directories (used by `@game-agent/agent-instructions`, `@game-agent/file-reference-local`, `@game-agent/sandbox-policy`, and `@game-agent/terminal-bash`). Configure `defaultDirectory` explicitly in daemons so `process.cwd()` drift does not scatter session roots.

### Minimal configuration

`@game-agent/working-directory` validates optional `defaultDirectory` (must be an absolute path; defaults to `process.cwd()`) in [`src/index.ts`](src/index.ts):

```yaml
- id: working-directory
  name: '@game-agent/working-directory'
  config: {}
```

| Field | Default | Purpose |
|---|---|---|
| `defaultDirectory` | `process.cwd()` | Absolute fallback working directory assigned to sessions lacking an explicit root |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Changing a session directory routes through the `working-directory/access` waterfall event before committing via `ctx.sessionProjections`, letting checkout/worktree managers coordinate active directory locks or fail cleanly with `WorkingDirectoryError` (`error.ts`). Surface changes notify the model declaratively through `@game-agent/system-prompt` rather than injecting synthetic user turns.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `WorkingDirectoryService` (`ctx.workingDirectory`), `Config`, `working-directory/access`, `get`/`ensure`/`set` |
| [`src/error.ts`](src/error.ts) | `WORKING_DIRECTORY_ERROR_CODES` (`WORKING_DIRECTORY_INVALID`, etc.) and `WorkingDirectoryError` |
| [`src/types.ts`](src/types.ts) | Import-free `workingDirectory` session projection type declaration (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`session/`](../README.md) — group overview of persistence, projections, and workspace anchoring.
- [`@game-agent/fs`](../../fs/fs/README.md) — underlying `ctx.fs` filesystem seam validating target directories.
- [`@game-agent/workspace`](../../workspace/workspace/README.md) — workspace registry owning session membership and roots.

-----

<a id="model-experience"></a>
## Model Experience

### Active working directory context (`systemPrompt`)

#### What the model sees

Models see the session's active absolute working directory inside the assembled system prompt / context section so relative path arguments in filesystem and shell tools have an unambiguous base.

#### Token effect

Contributes a single short path line (~15-25 tokens) inside the working-directory prompt section.

#### KV Cache effect

Directory paths remain stable throughout typical single-workspace sessions, changing only when `set()` explicitly switches the session root.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Directory validation and waterfall guards impose strict path requirements:

- Passing a relative `defaultDirectory` in `Config` throws at load (`working-directory: defaultDirectory must be absolute`).
- Any rejecting listener on `working-directory/access` aborts the change and leaves the recorded session directory unchanged.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
