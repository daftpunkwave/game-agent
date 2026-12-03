---
description: "Long-lived host bundle over @game-agent/base: binds a loopback HTTP and WebSocket listener with launch-token authentication, prints and saves the access URL, and serves sessions over the remote gateway without a browser front end."
kind: "package-bundle"
---

# @game-agent/host-app

English | [中文](README.zh.md)

## Summary

`@game-agent/host-app` turns `@game-agent/base` into a long-lived host that remote clients reach over HTTP and WebSocket. The shipped `host` profile composes `@game-agent/base` followed by this bundle; `game-agent --profile host` binds `127.0.0.1:3080` by default, prints an access URL carrying a launch token, and saves it to `$GAME_AGENT_HOME/attach/host.url`. Clients exchange the token for a cookie and call the session, workspace, and job controllers. It serves no browser page and no remote shell.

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

Select `"@game-agent/host-app"` after `"@game-agent/base"` in `gameAgent.profile.bundles`, or boot the shipped `host` profile directly:

```json
{
  "name": "game-agent-profile-host",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/host-app"]
    }
  }
}
```

```sh
pnpm game-agent --profile host
pnpm game-agent --profile host --port 0
pnpm game-agent --profile host --tls-cert ./server-chain.pem --tls-key ./server-key.pem
```

The host prints one line such as `game-agent host: http://127.0.0.1:3080/?token=…` and then `game-agent host: access URL saved to …/attach/host.url`. A client exchanges the token with `GET /connect?token=…&interactions=answer` (or `none`), keeps the first `Set-Cookie` pair, and sends it on `/api/<namespace>/<method>` requests and the `/api/remote.mux` WebSocket.

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) layers these rows over `@game-agent/base`:

| Patch target / plugin | Role | Details |
|---|---|---|
| `system-prompt` (override) | Sets coding persona | Sets `personaPrefix` to `"You are a coding agent powered by the {{model}} model."` |
| `approval` (override) | Bounded approval wait | Keeps the base `policy`; `timeoutMs` from `GAME_AGENT_APPROVAL_TIMEOUT_MS`, default `300000`. An expired approval is denied, never granted |
| `user-questions` (override) | Bounded question wait | `timeoutMs` from `GAME_AGENT_QUESTION_TIMEOUT_MS`, default `120000`; `onTimeout` from `GAME_AGENT_QUESTION_ON_TIMEOUT`, default `recommended` |
| `host-startup` (`@game-agent/host-app/startup`) | Parses the command line | Injects `cmdlineArgs`; parses `--host`, `--port`, `--public-url`, repeatable `--trusted-host`, `--tls-cert`, `--tls-key`, and `--help`; rejects wildcard hosts, non-numeric ports, unpaired TLS files, and malformed public URLs; provides `ctx.hostStartup` |
| `webserver` | Listener | Injects `hostStartup`; `host` defaults to `127.0.0.1`, `port` to `3080`; gzip compression |
| `connection`, `authentication-token`, `file-upload` | API transport and access | Trust fence with `trustedHosts` from the invocation; launch token and `/connect` exchange; streaming uploads |
| `remotes` | Event forwarding | Forwards host events, including approvals and user questions, to answering clients |
| `session-controller`, `workspace`, `workspace-controller`, `job-controller`, `workspace-files` | Remote API | Session commands and streams, workspaces, job records, and workspace file reads |
| `schedule`, `tool-schedule`, `time-context` | Reminders and context | Due reminders reach their target session; wall-clock context |
| `host-runtime` (`@game-agent/host-app`) | Access URL | Injects `hostStartup`; prints entry URLs once the tree settles and writes the first to the access file |

`host-runtime` also accepts `Config` fields `printUrl` (default `true`), `accessFileHome` (absent disables the file), `accessFileName` (default `host`), and `publicUrl`.

Approvals and questions are forwarded to clients, and a forwarded request waits for one to answer, so without a deadline an agent stalls whenever nobody is connected. Set either timeout variable to exactly `0` to wait indefinitely; any other value that is not a positive integer fails that row's config check at startup.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

[`src/startup.ts`](src/startup.ts) builds the command with `hostCommand`, validates it with `resolveHostOptions`, and provides `HOST_STARTUP_SERVICE` (`hostStartup`). The listener, the trust fence, and the runtime rows inject that service, so `--help` and rejected flags bind no port. A browser bundle layered over this one reuses `hostCommand` and `resolveHostOptions` and adds its own flags. [`src/index.ts`](src/index.ts) waits for `ctx.get('loader')?.await()` and `auditStartupEntries`, then emits `webserver/entry-url` for the advertised root (`publicUrl`, or the listener origin) and prints the entries that providers such as `host-authentication-token` contribute. It writes the first entry with `writeFileAtomic` (`mode: 0o600`, directory `0o700`) and removes the file in its effect disposer. A non-loopback plain-HTTP bind prints a warning on stderr.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | Profile patch over `@game-agent/base` |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch`; exports `.`, `./startup`, and `./public-url` |
| [`src/index.ts`](src/index.ts) | `host-runtime` plugin (`Config`, `accessFilePath`, `apply`) |
| [`src/startup.ts`](src/startup.ts) | `host-startup` plugin, `hostCommand`, `resolveHostOptions` |
| [`src/public-url.ts`](src/public-url.ts) | `parsePublicUrl` for advertised roots |
| [`src/runtime-internals.ts`](src/runtime-internals.ts) | Internal `stdout` and `stderr` test substitution seam |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/bundle/`](../README.md) — group overview of profile composition bundles.
- [`@game-agent/base`](../base/README.md) — the core bundle required beneath this one.
- [`@game-agent/host-authentication-token`](../../host/authentication-token/README.md) — the launch token and its `/connect` exchange.
- [`@game-agent/api-session-controller`](../../api/session-controller/README.md) — the session methods clients call.
- [`@game-agent/client-connection`](../../client/connection/README.md) — the client carrier a Node or browser client uses.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/base` plugins and this bundle's `system-prompt` override (`personaPrefix: "You are a coding agent powered by the {{model}} model."`), plus the reminder tools and wall-clock context it adds.

#### KV Cache effect

This bundle keeps a fixed single-line `personaPrefix` across turns; prefix caching and compaction behavior belong to `@game-agent/system-prompt`, `@game-agent/agent-loop`, and `@game-agent/compaction-basic`.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current constraints of the host profile.

- **Requires `@game-agent/base`**: the controllers need the base agent, session, storage, and Typert rows.
- **No browser front end**: requesting `/` with the token sets a browser cookie, but no page is served.
- **No remote shell**: the terminal controller is not mounted; add it in a profile patch only for trusted clients.
- **Stale access file after a forced kill**: the file is removed when the host unloads; a killed process leaves it behind, and its token no longer authenticates because every host process issues a new one.
- **Single-role access**: every exchanged cookie acts as the owner; per-client roles are not implemented.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
