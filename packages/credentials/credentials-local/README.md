---
description: "File-backed credentials provider ($GAME_AGENT_HOME/.credentials.yaml) layered over process environment, cwd .env, and user .env with atomic locking and hot reload."
kind: "package-reference"
---

# @game-agent/credentials-local

English | [中文](README.zh.md)

## Summary

`@game-agent/credentials-local` implements `ctx.credentials` over `$GAME_AGENT_HOME/.credentials.yaml` (`DOCUMENT_VERSION = 1`), layered above the inherited process environment, `<cwd>/.env`, and `$GAME_AGENT_HOME/.env`. It supports both reference writes (`set`/`unset`) and plugin-scoped record mutations (`modifyRecord`/`deleteRecord`) under a cross-process file lock with atomic `0o600` writes and `chokidar` hot reload. Choose this package for interactive and daemon deployments; omit it in one-shot runs that read only launch environment variables. POSIX mode bits are verified on load and reload, whereas Windows delegates access control to OS ACLs.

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

Mount `@game-agent/credentials-local` to provide `ctx.credentials` (`LocalCredentialProvider`) backed by an owner-private YAML store and environment fallbacks.

### When to choose it

Choose `@game-agent/credentials-local` when users or authorization flows persist credentials in `.credentials.yaml` or when external edits must hot-publish without restarting. When omitted—for example in [`@game-agent/headless`](../../bundle/headless/README.md)—consumers calling `resolveCredentialRef()` read only launch-time environment variables and `.env` files through `@game-agent/launch-environment`.

### Minimal configuration

Mount the plugin in a profile patch with defaults (all fields are optional):

```yaml
- id: credentials
  name: '@game-agent/credentials-local'
  config:
    watch: true
    debounceMs: 100
```

| Field | Type | Default | Description |
|---|---|---|---|
| `path` | `string` | `$GAME_AGENT_HOME/.credentials.yaml` | Explicit credentials YAML file path; overrides `gameAgentHome` |
| `gameAgentHome` | `string` | `$GAME_AGENT_HOME` or `~/.game-agent` | Base directory used when `path` is omitted |
| `watch` | `boolean` | `true` | Watch the YAML file with `chokidar` and hot-publish external changes |
| `debounceMs` | `number` | `100` | Write-settle window in milliseconds (`>= 0`) before reloading changed file contents |

See [`src/index.ts`](src/index.ts) for `Config`, `resolveSpec`, and `parseCredentialsDocument`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains storage precedence, concurrency locking, layout validation, and watcher error containment; configuration is covered in [Use this package](#use-this-package).

### Design concept

`LocalCredentialProvider` resolves `CredentialRef` values in strict precedence order: managed `.credentials.yaml` (`source: 'file'`), inherited process environment (`source: 'env'`), invocation `<cwd>/.env` (`source: 'project-env'`), and `$GAME_AGENT_HOME/.env` (`source: 'user-env'`). `CredentialKey` records live strictly under `records:` in `.credentials.yaml` with no environment fallback. Every mutation queues onto a single in-process `operations` promise chain, creates parent directories with `0o700`, acquires a cross-process lock (`withFileLock` with a `30_000` ms `DOCUMENT_LOCK_WAIT_MS` timeout), reconciles on-disk state so concurrent writers are never overwritten, validates JSON round-trip and key grammars, and writes atomically (`0o600`) via `@game-agent/atomic-write` before emitting seam update events. Pre-release flat documents without `version` are migrated once on boot into `version: 1` (`refs:`) via `renderFlatLayoutMigration`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LocalCredentialProvider`, `Config`, `resolveSpec`, `parseCredentialsDocument`, and `renderFlatLayoutMigration` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/credentials`](../credentials/README.md) — abstract `ctx.credentials` seam and key grammars implemented by this provider.
- [`@game-agent/authorization`](../authorization/README.md) — interactive flows committing records through `modifyRecord`.
- [`@game-agent/launch-environment`](../../util/launch-environment/README.md) — provides the inherited process and `.env` fallback layers.
- [`@game-agent/atomic-write`](../../util/atomic-write/README.md) — provides `withFileLock` and atomic `0o600` persistence.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/credentials-local` reads and persists secret files out-of-band without adding prompt text or tools.

#### KV Cache effect

None; `.credentials.yaml` reads, writes, and watcher reloads never modify system prompts, tool schemas, or message prefixes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified runtime constraints of `@game-agent/credentials-local`:

- POSIX-only permission check: `assertOwnerOnly` rejects group/other read bits (`mode & 0o077 !== 0`) on POSIX, but skips the check on Windows (`win32`), relying on filesystem ACLs instead.
- Shared 30-second lock budget: `refs` and `records` share one file lock with a fixed `30_000` ms (`DOCUMENT_LOCK_WAIT_MS`) contention wait ceiling.
- Managed file only for writes: `set()` and `unset()` mutate `.credentials.yaml`; fallback `.env` files and process environment variables are strictly read-only.
- Asymmetric parse failure handling: malformed YAML or unknown fields inside `refs`/`records` reject startup, while watcher reloads warn and retain the last valid snapshot; unknown top-level keys outside `version`, `refs`, and `records` stay on disk with a warning and resolve nothing.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
