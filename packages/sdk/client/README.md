---
description: "TypeScript SDK client: spawns the same-version game-agent --profile sdk runtime as a child process and drives sessions over stdio JSON-RPC through GameAgent and RigClient."
kind: "package-library"
---

# @game-agent/sdk-client

English | [中文](README.zh.md)

## Summary

`@game-agent/sdk-client` lets a Node program embed game-agent by starting it as a child process. `GameAgent` spawns `game-agent --profile sdk` from the installed `@game-agent/cli`, runs prompts, and returns the final answer with the session events; `RigClient` is the lower-level JSON-RPC client. It always starts a new runtime and cannot attach to one that is already running. Callers own the child's environment and must call `close()`.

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

### When to use it

Use it from a program outside game-agent that wants to run agent turns and read their results, such as a test runner, a batch job, or another service. Inside a game-agent composition, use the session and agent services directly instead.

### Entry point

```ts
import { GameAgent } from '@game-agent/sdk-client'

await using agent = new GameAgent({ model: 'my-model' })   // spawns `game-agent --profile sdk`
const result = await agent.run('Summarize the open issues')
console.log(result.finalResponse, result.finishReason)     // e.g. '…', 'completed'
```

`run` returns a `RunResult` with `sessionId`, `finalResponse`, `finishReason`, the root session's `events`, and every `notifications` entry. A failed launch or handshake rejects `start()` or the first `run()`; `close()` is idempotent and later runs reject. Exact contracts are in [`src/index.ts`](src/index.ts) and [`src/types.ts`](src/types.ts).

Common options (`GameAgentOptions`):

| Option | Default | Meaning |
|---|---|---|
| `model`, `provider` | `example-flash`, `messages` | Model route for SDK-created sessions; pass `model` for a real deployment |
| `profile` | `sdk` | Profile to spawn, for example `sdk-minimal` |
| `patches` | none | Ordered profile patch files for this launch |
| `gameAgentHome` | inherited | `GAME_AGENT_HOME` for the child |
| `env` | parent environment | Complete child environment; an object replaces the parent's |
| `gameAgentBin` | the installed CLI | Explicit CLI module path |
| `onUserQuestion` | none | Answers the ask-user tool's questions |
| `approvalRequests` | off | Lets the runtime send approval requests to `client.onRequest()` |

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design concept

[`src/launch.ts`](src/launch.ts) resolves `@game-agent/cli/package.json` from this package, requires the same version, and runs the file named by `bin["game-agent"]` (`lib/main.js`) with the current Node executable: `node lib/main.js --profile sdk [--patch …]`. In an unbuilt checkout, where `lib/main.js` is missing, it runs `src/main.ts` through tsx with `--conditions=@game-agent/source` and adds `src/sdk-source.game-agent.patch.yml`, which disables the Typert loader row. [`src/client.ts`](src/client.ts) owns the child process and the newline-delimited JSON-RPC transport: request correlation, timeouts, notification subscriptions, and a shutdown ladder of protocol `shutdown`, stdin EOF, `SIGTERM`, and `SIGKILL`. [`src/api.ts`](src/api.ts) adds sessions, prompt submission, and result collection on top.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public exports |
| [`src/api.ts`](src/api.ts) | `GameAgent` and `RigSession` run API |
| [`src/client.ts`](src/client.ts) | `RigClient` process and JSON-RPC client, error classes |
| [`src/launch.ts`](src/launch.ts) | CLI resolution and launch arguments |
| [`src/dispose.ts`](src/dispose.ts) | Bounded child-process teardown |
| [`src/types.ts`](src/types.ts) | Options, notifications, and `RunResult` |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/sdk/`](../README.md) — group overview of the SDK protocol, server, and client.
- [`@game-agent/sdk-app`](../../bundle/sdk-app/README.md) — the `sdk` profile this client spawns.
- [`@game-agent/sdk-minimal`](../../bundle/sdk-minimal/README.md) — the standalone minimal profile.
- [`@game-agent/sdk-jsonrpc-server`](../server/README.md) — the server side of the protocol.
- [`@game-agent/sdk-protocol`](../protocol/README.md) — wire types shared by both sides.

-----

<a id="model-experience"></a>
## Model Experience

None, as this library runs outside the runtime and sends only the caller's prompt text and content blocks; the spawned profile decides what the model sees.

#### KV Cache effect

None; the client adds nothing to the system prompt or message history beyond the prompts the caller submits.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints of the client and its launch contract.

- **Starts a new runtime only**: the client cannot connect to a runtime that is already running; it always spawns its own child process.
- **Placeholder default model**: without `model`, sessions request `example-flash`, which a real deployment does not serve.
- **Same-version CLI required**: the installed `@game-agent/cli` must match this package's version, or launch resolution fails.
- **Unbuilt checkouts start slowly**: the source launch transpiles the whole profile through tsx, which can take over a minute.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
