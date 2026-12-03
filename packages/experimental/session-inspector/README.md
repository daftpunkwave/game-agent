---
description: "Optional browser inspector for a Session's raw event log and live Chat groups and nodes, with a discovery-only Host entry."
kind: "package-reference"
---

# @game-agent/experimental-session-inspector

English | [中文](README.zh.md)

## Summary

`@game-agent/experimental-session-inspector` adds an optional Session Log tab to the browser's right sidebar. It displays raw Session events, lossless assistant-stream children, and the live Chat groups and nodes assembled from the same Session. The virtualized table supports confirmed type filters, expandable object details, and navigation between a row and the corresponding visible Chat content. Its Host entry remains empty; the browser plugin reads existing Session and Conversation services without adding model tools or prompts.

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

### Enable the optional overlay

This package is not mounted by the default Web composition. Install it as a dependency resolvable from the selected profile before using a package-name overlay; building a workspace checkout alone does not add it to the shipped CLI's dependency graph. After building the Web frontend and browser plugin artifacts, save the following patch list as `inspector.patch.yml` and pass it to the `web` profile:

```yaml
- id: session-inspector
  name: '@game-agent/experimental-session-inspector'
```

```sh
pnpm game-agent --profile web --patch ./inspector.patch.yml --no-open
```

Open the Host's printed access URL, select a Session, and open the Session Log tab from the right-sidebar guide. Removing the overlay removes the tab. The plugin takes no configuration; [`src/index.ts`](src/index.ts) remains the discovery-only Host entry and [`src/client/index.ts`](src/client/index.ts) owns browser registration.

### Required services and current dependencies

The browser requires `slots`, `locale`, `sessions`, `uiSession`, `uiConversation`, and `sidebarRightTabs`. The existing Web composition provides them. Inspecting live Chat nodes also requires the Chat view's definitions and DOM markers; the plugin does not implement another Chat assembler.

| Dependency | Current role |
|---|---|
| `@game-agent/client-store` | Observable table order and individual row values |
| `@game-agent/client-ui-primitives` | Tooltip and menu surfaces |
| `@game-agent/llm` | Lossless assistant-stream expansion |
| `@tanstack/react-virtual` (`^3.14.10`) | Table virtualization |
| `react`, `react-dom` (`^18.2.0`) | Browser rendering, portals, and synchronous reveal |
| `@game-agent/kernel` | Shared plugin identity and disposable effects |

Session, Chat, Conversation, locale, sidebar, renderer, and slot contracts are imported through their declared entries. Tests use `@game-agent/client-test-runtime` and `@testing-library/react` (`^16.3.3`); these are development dependencies, not additional product plugins.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The browser registers the `session-inspector-log` tab and the `sidebar.right.pane.tab` body. A cache keyed by the existing `SessionBinding` keeps each Session's Chat and raw-log models separate. Models subscribe only while observed; plugin disposal removes the tab, slot contribution, dictionaries, and active Chat picker.

The raw-log model preserves event identities when a live assistant attempt becomes durable and exposes its stream records as child rows. The Chat model reads the current target's node order and group membership. Neither model fabricates missing records. The table maintains hierarchy and scroll anchors while rows update; filters apply on confirmation rather than on every keystroke. Optional surrounding stars are trimmed with a linear scan, preserving literal stars inside arbitrarily long fragments. History-load errors published by the Session are shown even when the page promise fulfills; a Retry control preserves already loaded rows and requests another page explicitly. Object details and raw JSON are alternative presentations of the selected row. Picking or revealing Chat content uses the currently mounted Session's DOM, expands relevant folds, and cancels its highlight resources when the operation ends.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Empty Host `apply()` |
| [`src/client/index.ts`](src/client/index.ts) | Browser dictionaries and plugin service requirements |
| [`src/client/views/index.ts`](src/client/views/index.ts) | Session-bound tab registration and navigation actions |
| [`src/client/views/InspectorTable.tsx`](src/client/views/InspectorTable.tsx) | Virtualized rows, confirmed filters, hierarchy, and details |
| [`src/client/views/session-log/model.ts`](src/client/views/session-log/model.ts) | Incremental raw events and assistant-stream children |
| [`src/client/views/chat-node/model.ts`](src/client/views/chat-node/model.ts) | Live Chat groups and node sources |
| [`src/client/views/inspector.module.css`](src/client/views/inspector.module.css) | Inspector layout and highlight styling |
| [`package.json`](package.json) | Host and browser exports and module injection |

`./client` resolves to `src/client/index.ts` under the source condition, to `lib/client-face/client/index.d.ts` for types, and to the module-loader artifact `lib/client.js` at runtime. [`tsdown.config.ts`](tsdown.config.ts) uses the shared Client bundle preset; Host output remains ordinary TypeScript compiler output. The package contains 26 Client spec files and two Client fixtures.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/api-session-controller`](../../api/session-controller/README.md) — shared Session event windows and older-page loading.
- [`@game-agent/client-ui-chat`](../../client/ui-chat/README.md) — the inspected Chat target and DOM surfaces.
- [`@game-agent/client-ui-conversation`](../../client/ui-conversation/README.md) — target-neutral Conversation bindings and groups.
- [`@game-agent/client-ui-sidebar-right`](../../client/ui-sidebar-right/README.md) — tab registration and Session-bound navigation.

-----

<a id="model-experience"></a>
## Model Experience

None, as the Host entry is empty and the browser only reads existing Session and Conversation state.

#### KV Cache effect

None; the package adds no tool, prompt section, or Session event.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Opt-in browser feature**: headless and default Web profiles do not enable the inspector; browser artifacts must exist before the overlay can render it.
- **Loaded-window inspection**: rows cover the Session window currently available to the client. Older data uses shared Session paging, and unavailable rows are not reconstructed from formatted text.
- **Chat navigation requires a visible matching Session**: the picker and highlights use the main Chat DOM and existing node identities, not hidden or unrelated Sessions.
- **No additional access or redaction layer**: details show data already available to the authenticated Session client; the inspector grants no separate read-only role.
- **Host remains inert**: the Host entry has no behavior to test; the restored tests exercise the browser models, surfaces, filtering, scrolling, and disposal.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
