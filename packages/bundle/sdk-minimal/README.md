---
description: "Standalone minimal SDK profile bundle: one complete Kernel tree with stdio JSON-RPC, a Messages API route keyed by MODEL_API_KEY, a persistent shell tool, image reads, and JSONL sessions."
kind: "package-bundle"
---

# @game-agent/sdk-minimal

English | [中文](README.zh.md)

## Summary

`@game-agent/sdk-minimal` is a self-contained SDK profile that does not layer over `@game-agent/base`: its patch inserts the whole Kernel tree. The shipped `sdk-minimal` profile serves `@game-agent/sdk-client` over stdio JSON-RPC with one Messages API route, a persistent bash or PowerShell tool, image-only file reads, and JSONL sessions. Choose it when an embedding program wants a small, predictable tool set. It runs shell commands without a sandbox.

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

### Using this bundle in a profile

Select `"@game-agent/sdk-minimal"` as the only bundle, or pass `profile: 'sdk-minimal'` to `GameAgent` from `@game-agent/sdk-client`. The model key comes from `MODEL_API_KEY` and the endpoint from `MODEL_BASE_URL`.

```json
{
  "name": "game-agent-profile-sdk-minimal",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/sdk-minimal"]
    }
  }
}
```

```sh
MODEL_API_KEY=... MODEL_BASE_URL=https://models.example pnpm game-agent --profile sdk-minimal --help
```

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) inserts one complete tree:

| Rows | Role | Details |
|---|---|---|
| `sdk-app-startup`, `sdk-jsonrpc-server` | SDK protocol | Reuses the `@game-agent/sdk-app` startup plugin with `profile: sdk-minimal`; `maxTokensAsSuccess: false` |
| `llm`, `llm-api-extensions`, `messages-auth`, `llm-messages` | Model route | One Messages API route (`apiKeyEnv: MODEL_API_KEY`); context window from `GAME_AGENT_CONTEXT_WINDOW` (default `1000000`) |
| `system-prompt` | Prompt | `personaPrefix` from `GAME_AGENT_SYSTEM_PROMPT`; runtime identity and runtime context sections off |
| `persistent-bash` / `persistent-pwsh`, `pty`, `terminal-bash` / `terminal-pwsh` | Shell | One persistent shell per platform (bash off Windows, PowerShell on Windows), 300 s command timeout |
| `tool-fs` | Files | Only `readImage` is on; text read, write, and edit are off |
| `sandbox-policy` | Sandbox | `mode: danger-full-access`, workspace root `process.cwd()` |
| `sessions` | Persistence | JSONL under `$GAME_AGENT_HOME/sessions`, uncompressed |
| `session`, `agent`, `agent-loop`, `tools`, `compaction-basic`, `image-offload`, `token-meter`, and other core rows | Agent kernel | Each service row is listed explicitly; no optional producers |
| `mcp-resources` | MCP resources | Shared resource tools that appear only after an MCP server registers; no server is mounted |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

The package has no plugin of its own. [`src/index.ts`](src/index.ts) is an empty module entry; the bundle is the patch. Because the patch is a single `insert` of every row, user profile, home, and invocation patches still apply above it, but nothing from `@game-agent/base` is present. The startup row names `@game-agent/sdk-app`, so `--help` binds no transport and standard-input EOF ends the process exactly as in the `sdk` profile.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | The complete Kernel tree for this profile |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch` and depends on every package a row names |
| [`src/index.ts`](src/index.ts) | Empty module entry |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/bundle/`](../README.md) — group overview of profile composition bundles.
- [`@game-agent/sdk-app`](../sdk-app/README.md) — the `sdk` profile over `@game-agent/base`, and the startup plugin this bundle reuses.
- [`@game-agent/sdk-client`](../../sdk/client/README.md) — the client that spawns this profile.
- [`@game-agent/messages-auth`](../../llm/messages-auth/README.md) — how `MODEL_API_KEY` and `MODEL_BASE_URL` reach the route.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the rows this bundle inserts: the system prompt carries only `personaPrefix` (default `"You are a helpful software engineer assistant."`), and the model sees one persistent shell tool and an image-read tool.

#### KV Cache effect

With runtime identity and runtime context sections off, the system prompt is the fixed `personaPrefix` plus tool definitions; caching and compaction behavior belong to `@game-agent/system-prompt`, `@game-agent/agent-loop`, and `@game-agent/compaction-basic`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints follow from the minimal tree and the rows this repository ships today.

- **No sandbox**: `sandbox-policy` is `danger-full-access`, so shell commands run with the process's full permissions.
- **No text file tools**: `tool-fs` exposes only image reads; the model reads and edits text through the shell.
- **Environment-only credentials**: the key comes from `MODEL_API_KEY`; there is no credential store or interactive login.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
