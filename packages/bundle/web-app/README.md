---
description: "Browser bundle over @game-agent/host-app: serves the built front end, mounts the browser plugin roster, and opens the access URL in the default browser."
kind: "package-bundle"
---

# @game-agent/web-app

English | [中文](README.zh.md)

## Summary

`@game-agent/web-app` turns the long-lived host of `@game-agent/host-app` into a browser application. The shipped `web` profile composes `@game-agent/base`, `@game-agent/host-app`, and this bundle; `game-agent --profile web` binds `127.0.0.1:3080` by default, prints an access URL carrying a launch token, saves it to `$GAME_AGENT_HOME/attach/web.url`, and opens it in the default browser. The page lists sessions and workspaces, shows a conversation, sends prompts, and answers approvals and questions.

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

Build first: the page is the Vite output of `apps/web`, and each browser plugin is a tsdown artifact. `pnpm build` produces both. Then boot the shipped `web` profile, or select the three bundles in `gameAgent.profile.bundles`:

```json
{
  "name": "game-agent-profile-web",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/host-app", "@game-agent/web-app"]
    }
  }
}
```

```sh
pnpm build
pnpm game-agent --profile web
pnpm game-agent --profile web --no-open --port 0
```

The command line is the host one plus `--no-open`. Opening the printed URL exchanges the token for a cookie that can answer approvals and questions, then loads the page.

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) changes these rows of the layers below it and inserts the rest:

| Patch target / plugin | Role | Details |
|---|---|---|
| `host-startup` (disabled) | One parse of the command line | Replaced by `web-startup` |
| `host-runtime` (override) | Access URL | Restates its config with `accessFileName: web`, so a host and a web profile on one machine keep separate access files |
| `web-startup` (`@game-agent/web-app/startup`) | Parses the command line | The host flags plus `--no-open`; provides `ctx.hostStartup` and `ctx.webStartup` |
| `web-runtime` (`@game-agent/web-app`) | Front end and browser handoff | Serves `apps/web/dist` through the `frontend-static` fallback; provides `ctx.webApp`; registers `GAME_AGENT_WEB_URL`; opens the first openable entry URL once the tree settles, except over SSH |
| `client-hmr` | Plugin events | Graph changes, synced configuration, and rebuilt bundles reach the page |
| `modules` and the `ui-*` rows | Browser plugin roster | Each row's package declares `gameAgent.client`; `modules` scans the tree, composes the page boot data, and serves `/plugins/<id>/client.js` |

`web-runtime` accepts `Config` fields `openBrowser` (default `true`), `surfaceContext` (default `true`), and `publicUrl`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design concept

[`src/startup.ts`](src/startup.ts) builds the command with the host bundle's `hostCommand`, adds `--no-open`, validates the shared flags with `resolveHostOptions`, and provides both services, so the host rows read the same values they read in the host profile. [`src/index.ts`](src/index.ts) resolves the front end from the `@game-agent/web-frontend` package manifest at mount time; whether `dist/` exists is a request-time concern of the fallback owner. The browser handoff waits for the Loader and the startup audit, collects the entry URLs again, and runs the `open` package in a child process with a scrubbed environment; a failure is reported without the tokenized URL.

### Source map

| File | Role |
|---|---|
| [`game-agent.patch.yml`](game-agent.patch.yml) | Profile patch over `@game-agent/host-app` |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch`; exports `.` and `./startup` |
| [`src/index.ts`](src/index.ts) | `web-runtime` plugin (`Config`, `WebApp`, `apply`, test seams in `internals`) |
| [`src/startup.ts`](src/startup.ts) | `web-startup` plugin |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/host-app`](../host-app/README.md) — the host bundle this one is layered over.
- [`@game-agent/client-web`](../../client/web/README.md) — the boot shell of the page.
- [`@game-agent/client-modules`](../../client/modules/README.md) — the plugin roster, boot data, and `/plugins` route.
- [`apps/web`](../../../apps/README.md) — the Vite build of the page.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the layers below it; this bundle adds no model-facing plugin. The `GAME_AGENT_WEB_URL` shell variable is visible to commands the agent runs.

#### KV Cache effect

None; the browser rows do not change model requests.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Build required**: without `pnpm build`, the page is missing and plugin requests fail; the host still serves the API.
- **First set of panels**: sessions, workspaces, conversation, approvals, questions, tools, and settings. Further panels arrive with later changes.
- **Single-role access**: every exchanged cookie acts as the owner, as in `@game-agent/host-app`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
