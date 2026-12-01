---
description: "Model-facing glob and grep filesystem discovery tools spawning the packaged @vscode/ripgrep binary through ctx.subprocess."
kind: "package-reference"
---

# @game-agent/tool-fs-search

English | [中文](README.zh.md)

## Summary

`@game-agent/tool-fs-search` registers the model-facing `glob` and `grep` discovery tools backed by the packaged `@vscode/ripgrep` binary. Instead of running through `ctx.shell` or `ctx.fs`, both tools spawn `rg` directly via `ctx.subprocess` using plain argv vectors, preventing shell injection and flag confusion. `glob` returns modification-time-sorted file paths excluding VCS metadata directories, while `grep` parses `rg --json` output into line-numbered matches grouped by file. Over-cap inline results spill to `ctx.spillStore` when mounted.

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

Mount `@game-agent/tool-fs-search` alongside `tools`, `systemPrompt`, `subprocess`, and `workingDirectory` to expose fast workspace search tools.

### When to choose it

Choose `@game-agent/tool-fs-search` in co-located profiles where `ctx.subprocess` and `ctx.fs` operate on the same workspace tree so paths returned by `glob` and `grep` can be passed directly to `read`. Avoid it if `ctx.subprocess` executes in a separate filesystem world from `ctx.fs`.

### Minimal configuration

`sampleOverCapGlobResults` is required in `Config`; all cap and timeout fields have defaults:

```yaml
- id: tool-fs-search
  name: '@game-agent/tool-fs-search'
  config:
    sampleOverCapGlobResults: true
```

| Field | Type | Default | Description |
|---|---|---|---|
| `sampleOverCapGlobResults` | `boolean` | (required) | Sample over-cap `glob` pages across top-level entries when `true`; keep modification-time head when `false`. |
| `globMaxResults` | `number` | `100` | Maximum paths retained inline by one `glob` call before spilling. |
| `grepMaxMatches` | `number` | `250` | Maximum flat matches retained inline by one `grep` call before spilling. |
| `grepMaxLineBytes` | `number` | `2000` | UTF-8-boundary byte cap per matched-line preview. |
| `searchMetaMaxBytes` | `number` | `65536` | Byte cap on serialized `presentationMeta` search cards. |
| `rawOutputMaxBytes` | `number` | `20000000` | Maximum raw `rg` stdout bytes parsed before failing with `SEARCH_RAW_OUTPUT_OVERFLOW`. |
| `graceMs` | `number` | `3000` | Terminate-escalation grace period handed to `ctx.subprocess` (capped at `MAX_TIMER_DELAY_MS`). |
| `stderrMaxBytes` | `number` | `65536` | Retained stderr tail included in `SEARCH_*` failures. |
| `timeoutMs` | `number` | `30000` | Cooperative tool-call timeout budget attached as `ToolDefinition.timeoutMs`. |

See [`src/index.ts`](src/index.ts), [`src/glob.ts`](src/glob.ts), [`src/grep.ts`](src/grep.ts), and [`src/search-core.ts`](src/search-core.ts) for validation rules and `SearchErrorCode` definitions.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Plain argv ripgrep execution**: `buildGlobCommand()` (`--files --sort=modified --no-ignore --hidden` plus negated VCS globs `.git`, `.svn`, `.hg`, `.bzr`, `.jj`, `.sl` and simple directory prefix pruning) and `buildGrepCommand()` (`--json --regexp=...`) place search paths behind `--` and run `@vscode/ripgrep` via `ctx.subprocess.spawn()`.
- **Bounded retention and formatted spill**: `tools/post-execute` hooks intercept direct calls exceeding `globMaxResults` or `grepMaxMatches`, write the full formatted listing via optional `ctx.spillStore.saveText()`, and return the truncated inline view plus the spill locator.
- **Search card metadata**: [`src/presentation.ts`](src/presentation.ts) projects bounded `SearchResultView` metadata (`shape: 'paths'` or `'matches'`) within `searchMetaMaxBytes` so persisted session logs stay bounded.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Plugin entry (`name`, `inject`, `Config`, `apply`) registering `glob` and `grep` |
| [`src/glob.ts`](src/glob.ts) | `glob` tool schema, `buildGlobCommand()`, top-level sampling, and `tool:glob` prompt section |
| [`src/grep.ts`](src/grep.ts) | `grep` tool schema, `buildGrepCommand()`, `--json` parsing, and `tool:grep` prompt section |
| [`src/search-core.ts`](src/search-core.ts) | `runRipgrep()`, `SearchError` (`SEARCH_*` codes), line preview, and spill handoff |
| [`src/presentation.ts`](src/presentation.ts) | `SearchMeta` grouping and `SearchResultView` projection |
| [`src/direct-call.ts`](src/direct-call.ts) | Helper selecting top-level direct calls for `tools/post-execute` spill formatting |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Filesystem Group Overview](../README.md) — compares discovery tools with `ctx.fs` tools.
- [`@game-agent/subprocess`](../../subprocess/subprocess/README.md) — executes the underlying ripgrep spawns.
- [`@game-agent/util-ripgrep`](../../util/ripgrep/src/index.ts) — resolves and invokes the packaged `@vscode/ripgrep` binary.
- [`@game-agent/spill`](../../spill/spill/README.md) — optional `ctx.spillStore` used to persist over-cap search results.

-----

<a id="model-experience"></a>
## Model Experience

### `glob` and `grep`

#### What the model sees

`glob` and `grep` register scope-aware `ctx.systemPrompt` sections (`tool:glob`, `tool:grep`) directing the model to prefer them over shell `find`, `grep`, or `rg`. `glob` returns workdir-relative paths sorted by modification time (or sampled across top-level directories when over cap); `grep` returns file-grouped `lineNumber: line` matches. Over-cap calls include a spill recovery path when `ctx.spillStore` is available.

#### Token effect

Default caps (`globMaxResults: 100`, `grepMaxMatches: 250`, `grepMaxLineBytes: 2000`) keep broad repository searches compact in context, while `searchMetaMaxBytes: 65536` prevents oversized card metadata from bloating session history.

#### KV Cache effect

Both `tool:glob` and `tool:grep` prompt sections and tool schemas are static per scope (`ctx.tools.get(..., scope)`), keeping prompt prefixes cacheable across turns.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints verified in [`src/index.ts`](src/index.ts), [`src/glob.ts`](src/glob.ts), and [`src/grep.ts`](src/grep.ts):

- Spawns ripgrep via `ctx.subprocess` rather than `ctx.fs`, assuming the `ctx.workingDirectory` subprocess root and `ctx.fs` workspace share the same files (`read` follow-ups break if deployed across disjoint execution worlds).
- `grep` `include` accepts only one positive glob (e.g. `*.{ts,tsx}`); comma-separated lists and negated `!` patterns are rejected with `ToolArgsError`.
- Searches exceeding `rawOutputMaxBytes` (default 20 MB) fail with `SEARCH_RAW_OUTPUT_OVERFLOW` rather than streaming partial matches.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
