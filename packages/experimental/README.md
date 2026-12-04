---
description: "The experimental package group: opt-in Host plugins and browser views for tool-call review, Session inspection and measurements, history search, task timelines, and webhook-started sessions."
kind: "package-group"
---

# experimental/ — Opt-in Experimental Plugins

English | [中文](README.zh.md)

## Summary

The `experimental` group holds opt-in Host plugins and browser views; no shipped bundle under `packages/bundle/` enables them by default. `auto-review`, `session-search`, and `timeline` declare bundle patches, while Session Inspector and Client UI Stats can be selected by plugin rows. `tool-session-query` adds model tools for earlier sessions, and the browser plugins expose request inspection, task timelines, and run measurements without replacing the main conversation layout. `webhook` and `webhook-github` turn signed deliveries into workspace-backed sessions.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

The eight packages cover model review of tool calls, session inspection and measurements, history and planning, and webhook-started sessions. The Plugin column lists each package's `name` export; packages without one show their entry form instead.

Display resources provide localized titles and descriptions without separate detail pages. Package-specific icons are intentionally absent: plugin metadata leaves the optional icon unset, and the existing settings cards use text labels. Each package's README owns its detailed usage.

| Package | Plugin | Role |
|---|---|---|
| [`auto-review/`](auto-review/README.md) | `experimental-auto-review` | Reviewer-model authorization of each tool call under the Auto permission preset; can be enabled as a profile bundle layer |
| [`client-ui-stats/`](client-ui-stats/README.md) | empty Host `apply()`; browser `apply` | Optional Statistics conversation view for turn and step measurements |
| [`session-inspector/`](session-inspector/README.md) | empty Host `apply()`; browser `apply` | Optional raw Session log and live Chat-node inspection in the right Sidebar |
| [`session-search/`](session-search/README.md) | none; patch only | Profile layer adding an in-memory SQLite session index and `tool-session-query`; not listed by default |
| [`timeline/`](timeline/README.md) | `timeline` | Task trees, interval reports, reminders, and browser inspection; replaces todo when enabled as a profile bundle layer |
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
