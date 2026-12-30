---
description: "Host plugin (ctx.workspaceChanges) that records which files each top-level turn changed, from git working-tree snapshots and whole-file captures around file-tool edits, and serves per-file comparisons on demand."
kind: "package-reference"
---

# @game-agent/workspace-changes

English | [中文](README.zh.md)

## Summary

`@game-agent/workspace-changes` records which files each top-level turn changed. It snapshots the git working tree at turn start and turn end, captures whole files around each file-tool edit for paths git does not cover, and announces each summary with a `workspace/changes` session event. Clients read the summary and per-file line comparisons through `ctx.workspaceChanges` while the session lives. Choose it when a client shows a turn's changes; outside a git repository, or without git, only file-tool edits are listed.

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

Mount the plugin on the host next to `@game-agent/subprocess` and `@game-agent/fs`; it observes every top-level session that has a working directory.

### When to choose it

Choose `@game-agent/workspace-changes` when a client lists or compares the files a turn changed. It runs `git` for every top-level turn, so omit it where no client reads the summaries. Subagent sessions get no summary of their own; their edits show up in a parent turn's snapshot when they touch the same repository during that turn.

### Minimal configuration

```yaml
- id: workspace-changes
  name: '@game-agent/workspace-changes'
```

| Field | Type | Default | Description |
|---|---|---|---|
| `timeoutMs` | `number` | `30000` | Milliseconds one `git` command may run before the turn's record is abandoned |
| `outputMaxBytes` | `number` | `8388608` | Bytes of `git` output kept per command; a larger diff listing abandons the record |
| `maxFiles` | `number` | `500` | Files carried by one summary; `total` still counts every changed file |
| `maxFileBytes` | `number` | `2097152` | Largest file captured around an edit or read for a comparison |
| `diffTimeoutMs` | `number` | `100` | Milliseconds a line comparison may run before it shows every line as replaced |

Every field must be a positive integer; [`src/index.ts`](src/index.ts) defines `Config` and `apply()`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how snapshots and captures become a summary; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

A `TurnRecorder` per top-level session follows `turn/start`, `tool/result`, `workspace-root/change`, and `turn/end` events. A snapshot writes the complete work tree, including untracked but not ignored files, into a tree object through a private index and object store, so the repository's index, objects, refs, and work tree stay unchanged. File-tool edits are captured before they run: `fs/write-intent`, `fs/edit-intent`, and `fs/delete-intent` listeners copy the target once per turn, and tool execution waits for the copy. At turn end only captured paths the snapshots do not cover are compared from the copies: ignored files in the repository, every edited file when there is no snapshot, and files outside the working directory that are not under a temporary directory. The recorder then appends `workspace/changes` with the turn number, and keeps the summary on the host; `diff()` computes unified hunks with three context lines only when a client asks.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config`, `ctx.workspaceChanges`, and event listeners |
| [`src/recorder.ts`](src/recorder.ts) | `TurnRecorder`: per-turn snapshots, captures, summaries, and comparisons |
| [`src/git.ts`](src/git.ts) | `git` runner, private-index snapshots, tree reads, and gitlink discovery |
| [`src/capture.ts`](src/capture.ts) | Whole-file captures around file-tool edits |
| [`src/compare.ts`](src/compare.ts) | Line comparison with a time limit |
| [`src/numstat.ts`](src/numstat.ts) | Parser for `git diff-tree --numstat` output |
| [`src/paths.ts`](src/paths.ts) | Display paths relative to the working directory, the repository, or home |
| [`src/types.ts`](src/types.ts) | Summary and comparison types, the service interface, and the session event declaration |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/deliverables/`](../README.md) — group overview of delivery guidance, declarations, and change records.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — session directories whose changes move the recorder.
- [`@game-agent/fs-observation-policy`](../../fs/fs-observation-policy/README.md) — another listener on the same file mutation intents.

-----

<a id="model-experience"></a>
## Model Experience

None, as summaries and comparisons are served to clients through `ctx.workspaceChanges`, and the `workspace/changes` event that announces them carries only a turn number and is not part of the model context.

#### KV Cache effect

Recording adds no prompt text and no tools, so the cached request prefix is unaffected.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in [`src/index.ts`](src/index.ts), [`src/recorder.ts`](src/recorder.ts), and [`src/git.ts`](src/git.ts):

- Summaries live in host memory only; they are gone after the session is disposed or the host restarts, while the `workspace/changes` events stay in the log.
- Ignored files appear only when a file tool edited them, and files inside nested repositories or submodules never appear.
- A `git` command that times out or exceeds `outputMaxBytes` abandons that turn's record with a logged warning.
- Files larger than `maxFileBytes` and binary files are listed without a line comparison.
- Without `git`, changes made by shell commands are not recorded, because only file-tool edits are captured.
- If scratch-directory creation fails, the failed promise is cleared so disposal can finish and a later turn can retry creation.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
