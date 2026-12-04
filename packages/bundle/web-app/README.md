---
description: "Browser bundle over @game-agent/host-app: serves the built front end, mounts the browser plugin roster, and opens the access URL in the default browser."
kind: "package-bundle"
---

# @game-agent/web-app

English | [中文](README.zh.md)

## Summary

`@game-agent/web-app` adds a browser application to the long-lived host of `@game-agent/host-app`. The shipped `web` profile composes `@game-agent/base`, `@game-agent/host-app`, and this bundle; it binds `127.0.0.1:3080`, prints a launch-token URL, saves it to `$GAME_AGENT_HOME/attach/web.url`, and opens the browser by default. The page manages sessions, settings, files, terminals, schedules, and background jobs, displays conversations and deliverables, and answers approvals and questions. Anyone holding the access token can open a shell as the host user.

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
| `settings-controller` | Settings and credentials | Serves plugin configuration and stored-credential mutations to Settings |
| `llm-messages` (override) | First-run model setup | Keeps the built-in Messages provider editable before its endpoint is configured |
| `llm-compatible-providers` | Model providers | Settings can add Anthropic Messages, OpenAI Chat Completions, and OpenAI Responses providers |
| `agent-presets` and `agent-preset-*` | Agent presets | Supplies standard and PTC modes and saves user-authored NPC definitions. Settings can also choose the default for new sessions |
| `mcp-manager` | Managed MCP servers | Owns configured server lifetimes; no servers are configured by default |
| `session-log-download` | Session export | Serves authorized log ZIP downloads and adds browser Markdown copy actions |
| `terminal-controller` | Host shells | Enables the browser terminal as the host user; not mounted by the `host` profile |
| `message-feedback` and `action-cards` | Durable user interaction | Stores assistant ratings and action-card decisions |
| `deliverable-file-references`, `present`, `workspace-changes`, and `ui-deliverables` | File delivery | Adds file-reference guidance, explicit declarations, change summaries, comparisons, and authenticated native opens |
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

The Host rows add [`deliverable-file-references`](../../deliverables/deliverable-file-references/README.md) guidance, the [`present`](../../deliverables/tool-present/README.md) file-declaration tool, and [`action-cards`](../../interaction/action-cards/README.md) status notices for registered kinds. Browser rows add no model tools or prompts; the `GAME_AGENT_WEB_URL` shell variable is visible to commands the agent runs.

#### KV Cache effect

The file-reference guidance adds a stable system-prompt section; action-card notices extend request messages when decisions change. Browser rendering alone does not change model requests.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Build required**: without `pnpm build`, the page is missing and plugin requests fail; the host still serves the API.
- **Read-only file previews**: the [document viewer](../../client/ui-sidebar-documentpreview/README.md) opens workspace text, Markdown, source code, and supported images. Office, PDF, spreadsheet grids, and executable HTML remain outside this bundle.
- **Single-role access**: every exchanged cookie acts as the owner, as in `@game-agent/host-app`. The access token grants host-shell execution; do not share it with read-only observers.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
