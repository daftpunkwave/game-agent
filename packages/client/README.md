---
description: "The client package group: host and client RPC connections, terminal attach, web boot shell, synced config, stores, uploads, and browser UI plugins."
kind: "package-group"
---

# client/ — Client Connections, Stores, Uploads, and Browser UI

English | [中文](README.zh.md)

## Summary

The `client` group implements client connectivity and the browser UI of **game-agent**. Core packages provide the authenticated `/api` RPC bridge and reconnection carrier (`connection`), streaming uploads (`file-upload`), synced config types (`config`), observable stores (`store`), and the terminal attach client (`attach`). Browser runtime and `ui-*` packages provide the web boot shell (`web`), runtime module system (`modules`), localization (`locale`), slot composition (`ui-slots`, `ui-renderer`), layout, sessions, conversation, chat, tools, trajectory, settings, and workspace panels.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

Fifty-nine packages live directly under `packages/client/`. Browser code runs under `gameAgent.client.platform: "web"` (loaded lazily via `./client` or bundled statically into `apps/web`), while Node-hosted Client packages (`"node"`, such as [`attach/`](attach/README.md)) ship `bin` commands that Host code runs as child processes rather than importing ([`packages/AGENTS.md`](../AGENTS.md), `pnpm check:boundaries`).

### Connections, runtime, and core client services

| Package | Role |
|---|---|
| [`attach/`](attach/README.md) | Node terminal client (`game-agent-attach`): follows a session, sends prompts, answers approvals and questions |
| [`config/`](config/README.md) | Synced plugin configuration types (`ctx.config`, `SyncedConfig`) between host and clients |
| [`connection/`](connection/README.md) | Authenticated `/api` RPC bridge (`ctx.connection`), `Peer` admission, trust checks, and client reconnect carrier |
| [`file-upload/`](file-upload/README.md) | Streaming binary/image upload route (`ctx.fileUploads`) and prompt attachment receipts |
| [`hmr/`](hmr/README.md) | Live graph synchronization and development bundle reloads for Web client plugins |
| [`locale/`](locale/README.md) | Localization service (`ctx.locale`), language preferences, fallback, and typed dictionaries |
| [`modules/`](modules/README.md) | Client module system: host boot-graph composition and `/plugins/<id>/client.js` bundle serving |
| [`resources/`](resources/README.md) | Protocol-registered client resource providers and `useResource` hook |
| [`script-realm/`](script-realm/README.md) | Registry service (`ctx.scriptRealms`) for optional script-environment providers |
| [`script-realm-iframe/`](script-realm-iframe/README.md) | Same-origin iframe script environment provider registered on `ctx.scriptRealms` |
| [`shortcuts/`](shortcuts/README.md) | Device-local keyboard shortcut registry (`ctx.shortcuts`) |
| [`store/`](store/README.md) | React-free observable snapshot and Zustand/Immer store library (`createSnapshotStore`, `defineStore`) |
| [`web/`](web/README.md) | Framework-free two-stage web boot shell (`AppWebEntry`) and shared module table |

### Browser UI infrastructure and shell

| Package | Role |
|---|---|
| [`ui-context-menu/`](ui-context-menu/README.md) | Right-click context menu registry (`ctx.contextMenus`) decoupled from React components |
| [`ui-dockkit/`](ui-dockkit/README.md) | React-free split-tree docking layout kit with invertible operations and history |
| [`ui-file-drag/`](ui-file-drag/README.md) | Application-scoped file drag-and-drop service (`ctx.fileDrag`) and localized failure feedback |
| [`ui-input-trigger/`](ui-input-trigger/README.md) | Caret-based `/` and `@` input trigger pipeline and grouped candidate menu |
| [`ui-layout/`](ui-layout/README.md) | Three-column `AppFrame` shell layout, panel geometry service, and theme presentation |
| [`ui-primitives/`](ui-primitives/README.md) | Shared React UI atoms, icons, markdown/math rendering, and terminal/read/diff/search/web cards |
| [`ui-renderer/`](ui-renderer/README.md) | React bindings for `SlotRegistry` and Component Factories, plus the assembled web app root |
| [`ui-secret-mask/`](ui-secret-mask/README.md) | Client-side masking for recognized credentials in sent user text with per-value reveal |
| [`ui-slots/`](ui-slots/README.md) | Pure slot registry, Component Factories, derived prop types, and renderer install contract |
| [`ui-theme/`](ui-theme/README.md) | Theme, font-size, and font-family runtime (`ctx.theme`), `--ui-*` CSS tokens, and General settings rows |

### Browser UI domain plugins

| Package | Role |
|---|---|
| [`ui-action-cards/`](ui-action-cards/README.md) | Completed-answer action-card frames, registered kind bodies, and user actions |
| [`ui-agent-presets/`](ui-agent-presets/README.md) | Agent preset roster and the default composition for new sessions |
| [`ui-approval/`](ui-approval/README.md) | Browser approval UI answering Host permission requests over the scoped interaction path |
| [`ui-attachment/`](ui-attachment/README.md) | Attachment presentation in the composer, messages, and trajectory |
| [`ui-chat/`](ui-chat/README.md) | Browser Chat target rendering conversation nodes, historical images, actions, and scroll state |
| [`ui-commands/`](ui-commands/README.md) | Client `/` command source, per-session command directory, and popup/action registration |
| [`ui-conversation/`](ui-conversation/README.md) | Target-neutral conversation assembly, event/view registries, per-session bindings, and composer slots |
| [`ui-deliverables/`](ui-deliverables/README.md) | Changed-file comparisons, delivery cards, file references, and authenticated native opens |
| [`ui-file-actions/`](ui-file-actions/README.md) | Original-file saving and image clipboard actions |
| [`ui-goal/`](ui-goal/README.md) | Composer-context goal strip showing active goals with edit, pause, resume, and clear actions |
| [`ui-jobs/`](ui-jobs/README.md) | Background-job list and on-demand streaming record panels |
| [`ui-message-feedback/`](ui-message-feedback/README.md) | Assistant-message ratings and the shared feedback dialog |
| [`ui-model-selection/`](ui-model-selection/README.md) | Composer and command model selection over the shared Host catalog |
| [`ui-permission-presets/`](ui-permission-presets/README.md) | New-session permission defaults and the current-session permission picker |
| [`ui-reference/`](ui-reference/README.md) | Web `@file` and `@session` composer reference source and inline reference chips |
| [`ui-schedule/`](ui-schedule/README.md) | Host task-management page and Session reminder catalog |
| [`ui-session/`](ui-session/README.md) | React and Slot adapters (`ctx.uiSession`) for Session Controller lists and per-session context |
| [`ui-session-panel/`](ui-session-panel/README.md) | Session header and floating panel composed of registered sections |
| [`ui-session-status/`](ui-session-status/README.md) | Client session status table and `useSessionStatus` hook for running and unread state |
| [`ui-settings/`](ui-settings/README.md) | Settings domain plugin providing shared configuration forms, schema service, and slot contracts |
| [`ui-settings-agent-loop/`](ui-settings-agent-loop/README.md) | Agent-loop parallel tool-call limit on the Plugins section |
| [`ui-settings-general/`](ui-settings-general/README.md) | General and Plugins sections, settings chrome, and versioned welcome notice |
| [`ui-settings-models/`](ui-settings-models/README.md) | Model-provider settings and onboarding over settings and credentials |
| [`ui-settings-shell/`](ui-settings-shell/README.md) | Shell timeout and per-stream output limits on the Plugins section |
| [`ui-settings-subagent/`](ui-settings-subagent/README.md) | Subagent depth, parallel capacity, and selectable models on the Plugins section |
| [`ui-shortcuts/`](ui-shortcuts/README.md) | Shortcut reference, recording, and device-local preference editing |
| [`ui-sidebar/`](ui-sidebar/README.md) | Left sidebar shell with brand row, New Session action, collapse control, and Settings seat |
| [`ui-sidebar-documentpreview/`](ui-sidebar-documentpreview/README.md) | Workspace-confined text, Markdown, code, and image preview tabs |
| [`ui-sidebar-files/`](ui-sidebar-files/README.md) | Lazily loaded workspace directory tree and file-tab routing |
| [`ui-sidebar-right/`](ui-sidebar-right/README.md) | Right docking sidebar per session (`ctx.sidebarRight`, `ctx.sidebarRightTabs`) |
| [`ui-sidebar-terminal/`](ui-sidebar-terminal/README.md) | Interactive host-shell tabs in the right sidebar |
| [`ui-skill/`](ui-skill/README.md) | Web `/skill` reference source and skill tool call card |
| [`ui-subagent/`](ui-subagent/README.md) | Subagent conversation catalog, continuation routing, and reference source |
| [`ui-tool/`](ui-tool/README.md) | Tool call tree composition, keyed per-tool view slot, and built-in atomic tool cards |
| [`ui-trajectory/`](ui-trajectory/README.md) | Turn-aware trajectory ledger and timing overview registered into the conversation view ring |
| [`ui-user-questions/`](ui-user-questions/README.md) | Web `ask_user_question` and plan-review approval cards with timed wait and draft state |
| [`ui-workflow-run/`](ui-workflow-run/README.md) | Durable workflow-run conversation nodes and nested member disclosure |
| [`ui-workspace/`](ui-workspace/README.md) | Shared Workspace browser and directory picker with grouped or flat session rows |

<a id="related-documentation"></a>
## Related documentation

- [`packages/`](../README.md) — workspace package index and layer rules.
- [`host/`](../host/README.md) — underlying HTTP webserver and authentication token plugins.
- [`api/`](../api/README.md) — Typert Remote gateway and BFF controllers riding on client connections.
- [API and SDK Subsystem](../../docs/subsystems/api-and-sdk.md) — overall API, host, and transport architecture.

<a id="dev-note"></a>
## Dev Note

None.
