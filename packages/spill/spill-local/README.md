---
description: "LocalSpillStore provider implementing ctx.spillStore with private session-scoped files, traversal-safe naming, and startup age cleanup."
kind: "package-reference"
---

# @game-agent/spill-local

English | [中文](README.zh.md)

## Summary

`@game-agent/spill-local` implements the `ctx.spillStore` service (`LocalSpillStore`) on the local host filesystem. It writes each spilled text payload exclusively (`0600`) inside a hashed per-session directory (`0700`) under a configured `root` or a lazily created private directory under `os.tmpdir()`, returning an absolute file locator and `read`/`grep` retrieval guidance. On activation, it starts a best-effort, fiber-owned cleanup sweep that deletes regular spill files older than `cleanupPeriodDays` while leaving symlinks and unrelated files untouched. Long-lived processes sweep only at startup, not on a recurring timer.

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

Mount `@game-agent/spill-local` when local agents need durable filesystem spill storage for `@game-agent/spill-policy` or `@game-agent/session-reference`.

### When to choose it

Choose `@game-agent/spill-local` for single-host deployments where agents read spill files with local file and search tools. Replace it with an alternative `SpillStore` provider if spill artifacts must live in remote object storage or a database.

### Minimal configuration

Mount `@game-agent/spill-local` with no configuration to use a private `game-agent-spill-*` temp directory and a 30-day startup cleanup cutoff, or override `root` and `cleanupPeriodDays` in `game-agent.patch.yml`:

```yaml
- id: spill-local
  name: '@game-agent/spill-local'
  config:
    cleanupPeriodDays: 30
```

| Field | Type | Default | Description |
|---|---|---|---|
| `root` | `string` | Private `os.tmpdir()/game-agent-spill-<6>` | Base directory holding `session-<12-hex>` spill directories; resolved to an absolute path. |
| `cleanupPeriodDays` | `number` | `30` | Non-negative integer age cutoff in days for the startup cleanup sweep; `0` disables cleanup. |

See [`src/index.ts`](src/index.ts), [`src/store.ts`](src/store.ts), and [`src/cleanup.ts`](src/cleanup.ts) for `Config`, `saveTextFile`, and cleanup helpers.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`LocalSpillStore` pairs kernel-free exclusive file writing in [`src/store.ts`](src/store.ts) with an idempotent, symlink-safe startup sweep in [`src/cleanup.ts`](src/cleanup.ts) registered through `ctx.effect()`.

### Design concept

- **Traversal-safe exclusive writes**: `sessionDir()` hashes `sessionId` (`sha256` prefix of 12 hex chars) into `session-<hash>`, `encodeSegment()` escapes `.`, `..`, empty strings, `~`, and non-safe characters into `~XXXX` sequences, and `saveTextFile()` opens `<random-12-hex>-<encoded>` with flags `'wx'` and mode `0o600` inside a `0o700` directory.
- **Quiescent startup sweep**: Activation launches one non-blocking `runCleanup` promise stored on the fiber's `ctx.effect()` disposer so service availability is immediate while fiber disposal awaits sweep completion.
- **Conservative expiration**: `sweepSpillRoots()` validates trusted directory ownership on POSIX (`isTrustedDirectory`, `hasProtectedAncestors`), skips symlinks and non-`session-<12hex>` entries, deletes only regular files strictly older than `cutoffMs`, and prunes emptied session dirs plus emptied prior `game-agent-spill-<6>` default roots (never the active root).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalSpillStore` service, `Config` schema, and fiber-owned cleanup lifecycle |
| [`src/store.ts`](src/store.ts) | `privateRoot()`, `encodeSegment()`, `sessionDir()`, and exclusive `saveTextFile()` writer |
| [`src/cleanup.ts`](src/cleanup.ts) | `discoverDefaultRoots()`, `gatherSweepRoots()`, and `sweepSpillRoots()` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Spill Group Overview](../README.md) — overview of the `ctx.spillStore` seam, backend, and policy.
- [`@game-agent/spill`](../spill/README.md) — abstract `SpillStore` Service Definition implemented here.
- [`@game-agent/spill-policy`](../spill-policy/README.md) — primary caller persisting oversized tool outputs to `ctx.spillStore`.
- [`@game-agent/session-reference`](../../context/session-reference/README.md) — persists oversized cross-session snapshots through `ctx.spillStore`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/spill-policy` and `@game-agent/session-reference`: `LocalSpillStore.saveText` returns the saved absolute file path as `locator` and `'Use read with offset/limit, or grep this path to search within it.'` as `retrievalHint`, guiding the model toward bounded local reads.

#### KV Cache effect

None directly; file creation happens out-of-band and only affects prompts when a caller embeds the returned `SpillRef` notice.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current boundaries verified in [`src/index.ts`](src/index.ts), [`src/store.ts`](src/store.ts), and [`src/cleanup.ts`](src/cleanup.ts):

- Startup cleanup runs only once when the plugin activates; long-running processes do not expire files mid-run on a periodic schedule.
- Symlinked `session-*` directories, symlinks inside session directories, and POSIX directories writable by group or others are skipped without deletion.
- POSIX ownership and mode-bit protections (`0o700`, `0o600`, `isTrustedDirectory`, `hasProtectedAncestors`) are not enforced on Windows (`win32`).
- When `root` is omitted, each process creates a fresh `game-agent-spill-*` temp directory via `mkdtempSync`; resumed sessions rely on prior default roots remaining until `cleanupPeriodDays` elapses.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
