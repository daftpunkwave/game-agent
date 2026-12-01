---
description: "Stdio JSON-RPC server plugin (@game-agent/sdk-jsonrpc-server): serves initialize, session prompt/query/resume/wait, working-directory RPCs, approvals, user questions, and root shutdown."
kind: "package-reference"
---

# @game-agent/sdk-jsonrpc-server

English | [中文](README.zh.md)

## Summary

`@game-agent/sdk-jsonrpc-server` is a Kernel function plugin (`name = 'sdk-jsonrpc-server'`) that exposes **game-agent** over newline-delimited JSON-RPC 2.0 on stdio. It handles `initialize`, `session/prompt`, `session/query` (routing `/compact`, `/permission`, `/plan`, and `/goal`), `session/resume`, `session/wait`, working-directory RPCs, `approval/request`, `user-question/ask`, and `shutdown`, while streaming `session.event`, `session.status`, and in-process `subagent.*` notifications. Choose this plugin in SDK profiles rather than loading a web host. Because production wiring uses `process.stdout`, profiles must not load stdout loggers.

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

Mount `@game-agent/sdk-jsonrpc-server` in profiles driven by an external SDK client over stdin/stdout (without any stdout logger plugin).

### When to choose it

Use `@game-agent/sdk-jsonrpc-server` when an out-of-process TypeScript or Python SDK spawns **game-agent** and drives sessions over stdio JSON-RPC. For HTTP/HTTPS and browser RPC transport, use [`@game-agent/host-webserver`](../../host/webserver/README.md) and [`@game-agent/api-remote-gateway`](../../api/remote-gateway/README.md) instead.

### Minimal configuration

Mount the plugin in a profile patch (it exports named `name`, `inject`, `Config`, and `apply` with no default export):

```yaml
- id: sdk-jsonrpc-server
  name: '@game-agent/sdk-jsonrpc-server'
  config:
    maxTokensAsSuccess: false
```

| Field | Type | Default | Description |
|---|---|---|---|
| `maxTokensAsSuccess` | `boolean` | `false` | When `true`, maps `max-tokens` turn/subagent termination to `SdkRunStatus` `'ok'` |
| `input` | `Readable` | `process.stdin` | Programmatic/test transport input stream override (not in YAML schema) |
| `output` | `Writable` | `process.stdout` | Programmatic/test transport output stream override (not in YAML schema) |
| `exit` | `(code: number) => void` | `process.exit` | Programmatic/test process-exit hook invoked after `shutdown` (not in YAML schema) |
| `processEvents` | `RuntimeProcessEvents` | `process` | Programmatic/test process-event observer override (not in YAML schema) |

See [`src/index.ts`](src/index.ts) for `apply()` and readiness marker `sdkSessionActivation`, and [`src/server.ts`](src/server.ts) for `RigSdkJsonRpcServer`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains initialization gating, command routing, callbacks, and shutdown sequencing; configuration is covered in [Use this package](#use-this-package).

### Design concept

`apply()` injects `['agents', 'workingDirectory']`, wires `JsonRpcLineTransport` to `RigSdkJsonRpcServer`, provides `sdkSessionActivation`, and waits for `ctx.get('loader')?.await()` on `initialize` so async sibling entries settle before advertising `serverInfo` (`game-agent-sdk-runtime`). If `initialize` names `provider: 'messages'` without an existing registered adapter, the server lazily mounts `@game-agent/messages-auth` and `@game-agent/llm-messages-api-key`. `query()` validates content blocks via `queryContent()` and inspects leading `/` commands with `queryCommand()` (`/compact`, `/permission`, `/plan`, `/goal`), attaching `QueryActivity` to stream `session.query.completed` through quiescence and active goal completion; unrecognized or non-routing inputs fall through to `prompt()` (`sdk-user` source with optional `clientTimeZone`). `shutdown` flushes the transport, drains descendants and server-owned handles, disposes the root fiber, and calls `exit(0)`.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Named plugin exports (`name`, `inject`, `Config`, `apply`), loader readiness gate, and `shutdown` exit |
| [`src/server.ts`](src/server.ts) | `RigSdkJsonRpcServer` method routing, session lifecycle, approvals, and notifications |
| [`src/query-input.ts`](src/query-input.ts) | `queryCommand()` matcher for `/compact`, `/permission`, `/plan`, and `/goal` |
| [`src/query-content.ts`](src/query-content.ts) | `queryContent()` and `queryCommandImages()` block validation |
| [`src/query-activity.ts`](src/query-activity.ts) | `QueryActivity` observer emitting `session.query.completed` after goals/turns settle |
| [`src/user-questions.ts`](src/user-questions.ts) | `SdkUserQuestionBridge` forwarding `user-questions/request` over `user-question/ask` |
| [`src/process-events.ts`](src/process-events.ts) | `observeRuntime()` recording pre-teardown process events for disposal diagnostics |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/sdk-protocol`](../protocol/README.md) — wire framing (`JsonRpcLineTransport`) and message contracts served by this plugin.
- [`@game-agent/agent`](../../core/agent/README.md) — `ctx.agents` registry used to create, resume, and observe SDK sessions.
- [`@game-agent/working-directory`](../../session/working-directory/README.md) — `ctx.workingDirectory` backing `session/working-directory/get` and `set`.
- [`@game-agent/user-questions`](../../interaction/user-questions/README.md) — `user-questions/request` waterfall bridged by `SdkUserQuestionBridge`.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, by admitting user prompts and inline images (tagged with `sdk-user` / `user` source and optional `clientTimeZone`), forwarding `approval/request` and `user-question/ask` decisions, and streaming `session.event` / `session.query.completed` outputs back to the host client.

#### KV Cache effect

None directly; prompt sections, tool schemas, and KV Cache stability follow the initialized model route and mounted agent plugins, while `initialize()` rejects reinitialization once configured.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Verified constraints of `@game-agent/sdk-jsonrpc-server`:

- Reserved stdout channel: production wiring attaches `process.stdout` directly to `JsonRpcLineTransport`, so profiles mounting this plugin must not load any stdout logger.
- Single initialization and `messages`-only fallback: `initialize()` configures one `provider`, `model`, `cwd`, and optional `maxTokens` for all SDK sessions without reinitialization, and lazily mounts only the `messages` adapter if no adapter is already registered.
- Root-session-only resume and local subagent notifications: `session/resume` rejects subagent sessions (requiring the root session), refuses `permissionMode` overrides on sessions already restored by reminders, and `subagent.finished` emits only for in-process (`info.local`) subagents.
- Host-plane composition assumption: `createSession()` expects model-facing plugins on the host context and does not automatically bind `@game-agent/agent-preset-registry` presets.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
