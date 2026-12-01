---
description: "Workspace instruction loader (AGENTS.md / CLAUDE.md) injecting baseline and file-touch incremental instructions within per-chain byte caps."
kind: "package-reference"
---

# @game-agent/agent-instructions

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-instructions` loads `AGENTS.md`, `CLAUDE.md`, and local overlay instruction files from user-global roots (`$GAME_AGENT_HOME`, `$AGENTS_HOME`) and ancestor project directories, injecting them as durable context before the first model step. When `read`, `write`, or `edit` tool executions touch deeper workspace paths, the plugin discovers nested instruction files and reconciles additions, edits, or removals incrementally. User-global and project chains each receive a required `maxBytes` UTF-8 budget, deduplicating identical trimmed content per directory group. Without an active `ctx.fs` service, the plugin mounts as a safe no-op.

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

Mount `@game-agent/agent-instructions` alongside `@game-agent/agent`, `@game-agent/working-directory`, and an optional `@game-agent/fs` provider.

### When to choose it

Choose this package when coding or workspace agents should honor repository `AGENTS.md` / `CLAUDE.md` conventions automatically across user-global settings, project roots, and touched subdirectories. Omit it in pure game-protocol simulations where no workspace filesystem or instruction files exist.

### Minimal configuration

`@game-agent/base` mounts the plugin with `maxBytes: 65536`; `maxBytes` is required and non-positive or non-finite values disable loading:

```yaml
- id: agent-instructions
  name: '@game-agent/agent-instructions'
  config:
    maxBytes: 65536
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxBytes` | `number` | Required | Per-chain UTF-8 byte cap (user-global chain and project chain each bounded by `maxBytes`, up to `2 * maxBytes` combined); `<= 0` or non-finite disables loading. |
| `projectRootMarkers` | `string[]` | `['.git']` | Directory entries searched upward from `cwd` to locate the project root boundary. |
| `maxSourceBytes` | `number` | `1048576` | Positive integer byte limit for reading a single instruction file; oversized files are ignored. |
| `instructionFileCandidates` | `string[]` | `['AGENTS.md', 'CLAUDE.md']` | Ordered per-directory candidate filenames; trimmed-content duplicates collapse to the earliest file. |
| `localInstructionFileCandidates` | `string[]` | `['AGENTS.local.md', 'CLAUDE.local.md']` | Ordered local overlay candidates loaded after base candidates with the same per-directory deduplication; `[]` disables overlays. |

See [`src/index.ts`](src/index.ts) and [`src/config.ts`](src/config.ts) for `Config`, `discoverBaselineInstructionFiles`, `loadBaselineInstructions`, and `renderAgentInstructions`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin maintains per-session baseline identity and `FsVersion` metadata caches so unchanged files skip redundant content reads across steps.

### Design concept

- **Baseline discovery and budgeting**: [`src/files.ts`](src/files.ts) resolves `$GAME_AGENT_HOME` / `$AGENTS_HOME` plus ancestors from `projectRoot` down to `cwd`; [`src/render.ts`](src/render.ts) renders each chain independently within `maxBytes` (dropping broadest ancestor files first, then binary-searching truncation on the most specific file) before wrapping the merged frame in `<system-reminder>...</system-reminder>`.
- **Incremental reconciliation**: [`src/state.ts`](src/state.ts) compares visible durable `'agent-instructions'` history against live `ctx.fs` probes (`FsVersion` + SHA-1 digests in [`src/digest.ts`](src/digest.ts)), emitting `set`, `replace`, or `remove` transitions only when rendered content changes.
- **Step-safe touch queueing**: `tools/result` captures `file_path` arguments from successful `read`, `write`, and `edit` executions (propagating nested child touches up to the root call) and queues reconciliation after `step/end` if a step is currently open, synced into `agent.inbox` and finalized on `agent/pre-step`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Function plugin (`name`, `inject`, `Config`, `apply`), inbox sync, and `agent/pre-step` / `tools/result` hooks |
| [`src/config.ts`](src/config.ts) | `Config` schema, `resolveConfig()`, `resolveDiscoveryConfig()`, and `workspaceBaselineIdentity()` |
| [`src/files.ts`](src/files.ts) | Project-root lookup, ancestor/descendant walks, deduplication, and bounded `ctx.fs` reads |
| [`src/render.ts`](src/render.ts) | `<system-reminder>` rendering, scope key encoding, and dual-chain UTF-8 byte budgeting |
| [`src/state.ts`](src/state.ts) | `MessageSourceMap['agent-instructions']`, version caching, and `reconcileInstructionContext()` |
| [`src/digest.ts`](src/digest.ts) | `instructionContentSha1()` and `trimmedInstructionDigest()` helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Context Group Overview](../README.md) — compares all context injectors in `packages/context/`.
- [`@game-agent/fs`](../../fs/fs/README.md) — optional `ctx.fs` provider used to discover, probe, and read instruction files.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — resolves the session's working directory used as discovery base.
- [`@game-agent/home-paths`](../../util/home-paths/README.md) — resolves `$GAME_AGENT_HOME` and `$AGENTS_HOME` user-global directories.

-----

<a id="model-experience"></a>
## Model Experience

### Workspace instruction messages

#### What the model sees

Before the first request (and when nested directories or edited files reconcile), the model sees user-role messages wrapped in `<system-reminder>...</system-reminder>` containing baseline sections (`Instructions from: <displayPath>`) or change sections (`Additional instructions from:`, `Updated instructions from:`, `Instructions removed:`) plus truncation/omission markers when `maxBytes` is exceeded.

#### Token effect

The initial baseline contributes up to `2 * maxBytes` UTF-8 bytes combined across the user-global and project chains; later steps inject zero tokens unless touched paths reveal new files or `FsVersion`/digest checks detect edits or removals.

#### KV Cache effect

Baseline and reconciled instruction messages commit as durable conversation history messages rather than mutating the system prompt, preserving prefix cache hits across turns until an instruction file actually changes.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/config.ts`](src/config.ts), and [`src/state.ts`](src/state.ts):

- `maxBytes` has no schema default and is required; `ctx.fs` must also be mounted at runtime or the plugin stays a no-op.
- Dynamic nested discovery inspects only successful `read`, `write`, and `edit` tool executions carrying a `file_path` string argument; files modified solely by shell commands are discovered only after a tracked file tool touches that directory.
- Instruction files larger than `maxSourceBytes` (default `1,048,576` bytes) are skipped silently without partial reading.
- `projectRoot` is resolved dynamically from `projectRootMarkers` (`['.git']`); adding or removing marker directories mid-session changes relative scope keys against prior durable baselines.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
