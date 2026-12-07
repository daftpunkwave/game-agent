---
description: "Terminal client that attaches to a running host: follows one session, sends messages, and answers forwarded approvals and questions."
kind: "package-library"
---

# @game-agent/client-attach

English | [中文](README.zh.md)

## Summary

`@game-agent/client-attach` is the client behind `game-agent attach`. It connects to a host already running `game-agent --profile host`, follows one session line by line, sends the lines a person types as messages, and lets the person answer the approvals and questions the host forwards. It is the first Node-hosted Client package (`gameAgent.client.platform: "node"`): it ships the `game-agent-attach` command, which the CLI runs as a child process, and it runs no model and starts no host. Leaving it leaves the host and the session running.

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

Use `game-agent attach` to watch or steer an agent that keeps running on a host, for example a long-lived game agent, and to answer its approvals from a terminal. Use `--json` to feed the same events to a script: the shared event types match `game-agent --profile headless --json`. Use the SDK client instead when a program should start and own its own agent process.

### Entry point

The host's access URL comes from the first argument, then `GAME_AGENT_ATTACH_URL`, then the access file the host writes (`$GAME_AGENT_HOME/attach/<profile>.url`, profile `host` by default):

```sh
game-agent attach --last                     # follow the most recently updated session
game-agent attach --list --json              # list sessions for a script
echo "check the spawn config" | game-agent attach --new --exit-on-idle --json
```

Typed lines send a message, or run a command: `/steer <text>`, `/cancel`, `y <ref>` and `n <ref>` for a pending approval (`y` or `n` alone answers the oldest approval), `a <ref> <answer>` for a pending question, `/pending`, and `/detach`. An answer shortcut runs as a command only when it targets a pending request; otherwise the full line is sent as a message. Exit codes: 0 done, 1 a waited-for turn did not complete with `--exit-on-idle` or an unexpected client failure, 2 usage, 3 host unreachable or token rejected, 4 session not found, 5 disconnected longer than `--reconnect-timeout` (60 s by default). Programs can call `runAttach(args, io)` from [`src/index.ts`](src/index.ts) with their own streams.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

The client exchanges the launch token at `/connect` for an API cookie and composes `@game-agent/client-connection` with `@game-agent/api-remote-gateway/client`. The host revokes the cookie when its socket closes, so the Connection's `beforeConnect` hook exchanges the token again before every reconnect; a 401 there stops the Connection in its `rejected` state and the client exits with code 3. Following uses `session/follow` under the reconnecting `$stream` supervisor: each generation opens with a snapshot, events are delivered once by `seq`, and a gap left by a long disconnection is paged back with `session/events` (at most 1,000 events, otherwise a `gap` status is printed). Events are projected by `@game-agent/session-run-events`, the projection the headless `--json` stream uses.

With `--exit-on-idle`, accepted prompt IDs remain pending across state-read failures, and state reads are retried without resending messages. An absent prompt is classified as failed only after follow covers the sampled state cursor; delayed completion events are delivered before exit. Queue removals made by other clients also refresh the cached pending count. Queued and steering prompts block idle exit, but non-waking context items do not. Thrown prompt RPC failures and returned `gateway/internal` results are uncertain admission and are reconciled rather than overriding durable completion. The exit status reflects the final waited-for turn rather than aggregating earlier turn outcomes, except that confirmed prompt rejection, confirmed absence of submitted work, or an input-handler failure keeps exit code 1 even if a later turn completes. When the final turn record arrives before the Host reports idle at the same cursor, a post-turn state read starts before the exit check and continues until idle convergence rather than requiring another follow event.

Every inbox splice refreshes queue state, including newly inserted foreign prompts. Only one state read is in flight; changes during that read request one fresh sample before idle can be confirmed. Each fresh read starts an independent `--reconnect-timeout` deadline, including the first read. Failed retries within the same followed snapshot preserve that budget, while a successful response clears it. A superseded read remains bounded until it settles, then its replacement receives a full new deadline. Missing Sessions and malformed state requests terminate with code 4 or 1. An unanswered read or exhausted outage budget terminates with code 1 without claiming rejected admission; only the first failure and deadline exhaustion are reported during one outage.

`/detach` leaves an already-running input RPC immediately; any earlier queued lines that cannot run are reported with exit code 1. If the preceding lines are queued but no handler has started yet, as with one stdin chunk, the client lets that prefix drain in order for at most `--reconnect-timeout`; an expired grace period reports unfinished input and exits 1. Detach cancels state and prompt calls, ignores late input results, and does not wait for non-cancellable RPCs after shutdown starts. Exit code 0 for an explicit detach confirms client shutdown, not delivery of an in-flight request.

A follow gap is reported explicitly. Claimed local work stays unconfirmed until its matching turn end is observed; a later completed foreign turn cannot replace that missing proof. A numbered `step/start` or `step/end` supplies the current turn identity when its opening record was cropped; unidentified claims from the same uninterrupted turn are promoted to that number. A later turn start or a numbered step incompatible with older proof folds that proof into one failure flag instead of retaining historical turn identities. If an idle sample leaves submitted work unconfirmed, exit code 1 represents incomplete confirmation, not a Host rejection. Replaying the local turn end, or later completing queued work still visible after a gap, preserves normal completion.

Approvals and questions arrive because the client registers the client `agent` Context adapter for the followed session only; requests for other sessions resolve to no Context and are left to other clients or the host. The client never decides by itself: a request stays pending until the person answers it or the host withdraws it (another client answered first, or the host's deadline settled it). A dropped connection does not decline a request; the host delivers it again after reconnection, where it keeps its earlier `ref`.

### Source map

| File | Role |
|---|---|
| [`src/bin.ts`](src/bin.ts) | `game-agent-attach` command: arguments, Ctrl+C handling, process exit code |
| [`src/index.ts`](src/index.ts) | `runAttach`: access URL resolution, session choice, follow loop, input commands, exit-on-idle |
| [`src/args.ts`](src/args.ts) | `parseAttachArgs` and `ATTACH_USAGE` |
| [`src/connect.ts`](src/connect.ts) | `parseAccessUrl`, `redactToken`, token exchange, Connection composition with `beforeConnect` |
| [`src/follow.ts`](src/follow.ts) | `followSession`: supervised follow, `seq` deduplication, gap backfill |
| [`src/interactions.ts`](src/interactions.ts) | Client `agent` adapter, pending approvals and questions, answer parsing |
| [`src/render.ts`](src/render.ts) | JSON and text writers for run events and attach-only events |
| [`src/errors.ts`](src/errors.ts) | `AttachError` and its exit codes |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`client/`](../README.md) — group overview, including the Node-hosted Client package convention.
- [`@game-agent/host-app`](../../bundle/host-app/README.md) — the `host` profile this client attaches to, its access file, and its approval and question deadlines.
- [`@game-agent/session-run-events`](../../session/session-run-events/README.md) — the run-event projection shared with `--profile headless --json`.
- [`@game-agent/client-connection`](../connection/README.md) — the Connection loop and its `beforeConnect` hook.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/client-attach` runs outside the host and sends only the text a person types and the answers they give; the host's profile decides what the model sees.

#### KV Cache effect

This client adds nothing to the model's context beyond the messages the person sends, which reach the model as ordinary user messages.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The first version covers one session at a time in a line-oriented terminal:

- Subagent sessions are not followed separately; their parent shows their tool calls and results.
- Live assistant output is not streamed: text appears when the step commits it, so a retried attempt never shows.
- The host does not put its request identity on the wire, so a redelivered approval is matched to its earlier `ref` by tool name, call id, and reason; two identical pending requests share one match.
- `game-agent attach` accepts host access URLs at the root path only; it rejects path-prefixed URLs advertised with `--public-url`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
