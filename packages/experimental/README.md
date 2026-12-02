---
description: "The experimental package group: opt-in Host plugins under packages/experimental/ for model review of tool calls, session inspection, earlier-session search, the timeline planner, and webhook-started sessions."
kind: "package-group"
---

# experimental/ — Opt-in Experimental Host Plugins

English | [中文](README.zh.md)

## Summary

The `experimental` package group holds opt-in Host plugins; no shipped bundle under `packages/bundle/` enables any of them by default. `auto-review`, `session-search`, and `timeline` each declare a bundle patch, so a profile can enable them as a bundle layer, and `session-search` is not listed by default. `tool-session-query` adds model tools for earlier sessions of the same workspace, `session-inspector` is an inert Host stub whose browser inspector is not in this repository, and `webhook` with `webhook-github` turns signed GitHub deliveries into workspace-backed sessions.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The seven packages cover model review of tool calls, session history and planning, and webhook-started sessions. The Plugin column lists each package's `name` export; packages without one show their entry form instead.

| Package | Plugin | Role |
|---|---|---|
| [`auto-review/`](auto-review/README.md) | `experimental-auto-review` | Reviewer-model authorization of each tool call under the Auto permission preset; can be enabled as a profile bundle layer |
| [`session-inspector/`](session-inspector/README.md) | none; empty `apply()` | Host stub of the Session Inspector; the browser inspector is not in this repository |
| [`session-search/`](session-search/README.md) | none; patch only | Profile layer adding an in-memory SQLite session index and `tool-session-query`; not listed by default |
| [`timeline/`](timeline/README.md) | `timeline` | Task trees, interval reports, and reminders that replace the todo tool in long sessions; Host half only; can be enabled as a profile bundle layer |
| [`tool-session-query/`](tool-session-query/README.md) | `tool-session-query` | Model-facing tools that search, trace, and read earlier sessions of the caller's workspace |
| [`webhook/`](webhook/README.md) | `WebhookRuntime` (default `Service` export) | Fire-and-forget rule runtime (`ctx.webhookRuntime`) that creates workspace-backed sessions |
| [`webhook-github/`](webhook-github/README.md) | `webhook-github` | Signed GitHub HTTP route that dispatches deliveries to `ctx.webhookRuntime` |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — index of all package groups and the layer rules.
- [`@game-agent/session-query`](../session-query/session-query/README.md) — the `ctx.sessionQuery` contract behind the session history tools.
- [`@game-agent/permission-presets`](../interaction/permission-presets/README.md) — the permission preset registry that `auto-review` adds the Auto preset to.
- [`@game-agent/host-webserver`](../host/webserver/README.md) — the web server that hosts the GitHub webhook route.

<a id="dev-note"></a>
## Dev Note

None.
