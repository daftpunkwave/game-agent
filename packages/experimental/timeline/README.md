---
description: "Optional Host and browser Timeline plugin and bundle layer with persisted task trees, progress, interval reports, planning guidance, and Host-backed browser settings."
kind: "package-bundle"
---

# @game-agent/timeline

English | [中文](README.zh.md)

## Summary

`@game-agent/timeline` is a Host plugin that replaces the todo tool in long-running sessions. The agent plans with weighted task trees through five `timeline_*` tools, and every change is a durable session record. The plugin adds planning guidance and a turn-start plan preview, reminds the agent when its plan goes stale, and writes interval reports through separate tool-free model queries. Its manifest declares a bundle patch that inserts one `timeline-experimental` row. Its optional browser face shows task trees, interval reports, a progress strip, and Host-backed settings.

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

Select `"@game-agent/timeline"` in `gameAgent.profile.bundles` after a bundle that already provides the services the plugin injects (`agents`, `sessions`, `sessionProjections`, `tools`, `llm`, `systemPrompt`) and a session persistence backend, such as `"@game-agent/base"`.

```json
{
  "name": "game-agent-profile-timeline",
  "private": true,
  "dependencies": {},
  "gameAgent": {
    "profile": {
      "bundles": ["@game-agent/base", "@game-agent/timeline"]
    }
  }
}
```

### Enable the optional browser overlay

Timeline is not mounted by the default Web composition because enabling its Host plugin changes the available planning tools and masks Todo by default. Install it as a dependency resolvable from the selected profile before using a package-name overlay; building a workspace checkout alone does not add it to the shipped CLI's dependency graph. After building the Web frontend and browser plugin artifacts, save the following patch list as `timeline.patch.yml` and add it to the `web` profile:

```yaml
- id: timeline-experimental
  name: '@game-agent/timeline'
```

```sh
pnpm game-agent --profile web --patch ./timeline.patch.yml --no-open
```

Open the Host's printed access URL and select a Session. Timeline contributes a right-sidebar task-tree and report page, a composer progress strip, and a `timeline_tasks` receipt view. The report history is a named, keyboard-focusable scroll region that retains native scrolling and keyboard zoom. Its settings card appears in Plugins only while the Host serves the `timeline-experimental` configuration namespace; the card provides a one-line summary and a full settings page. Removing the overlay removes these surfaces and the Host planning behavior.

### Browser services and current dependencies

The browser requires `slots`, `locale`, `sidebarRightTabs`, `sidebarRight`, `configForms`, `connection`, and `sessions`. The existing Web composition provides them. When `commandUi` is available, a successful `/timeline` command opens the task-tree sidebar.

| Dependency | Current browser role |
|---|---|
| `@game-agent/client-store` | Session view state, settings drafts, and minute clock |
| `@game-agent/client-ui-primitives` | Existing controls, Markdown, dialogs, progress help, and tool receipts |
| `react` (`^18.2.0`) | Browser rendering |
| `d3-time` (`3.1.0`, ISC) | Calendar ticks on the report time axis |
| `@types/d3-time` (`^3.0.4`), `@testing-library/react` (`^16.1.0`), `react-dom` (`^18.2.0`) | Development-only axis types and Client source tests |
| Locale, renderer, Conversation, Session, settings, sidebar, tool, command, and connection workspace contracts | Type-only service and slot integration through declared entries |

Host dependencies and behavior remain unchanged. Browser settings use the shared `@game-agent/client-ui-settings` forms and current `plugins.item` slot, not a plugin-manager configuration slot.

### What you get

[`game-agent.patch.yml`](game-agent.patch.yml) inserts one row:

| Row | Role | Details |
|---|---|---|
| `timeline-experimental` (`@game-agent/timeline`) | Timeline plugin | No `config` block, so every field uses its schema default; `todo_write` is masked for the agents Timeline owns because `allowTodo` defaults to `false` |

The plugin registers:

- five model-facing tools: `timeline_tree`, `timeline_tasks`, `timeline_pull`, `timeline_read`, and `timeline_reply`;
- the `timeline:planning` system prompt section and the `timeline:state` and `timeline:maintenance` context snapshots;
- the `timeline` session projection, whose view (trees, discussions, selected tree, reports, and the last report error) is delivered to clients;
- the `ctx.timeline` service (`TimelineStorage`) and the `timeline/priority` event;
- the `/timeline` slash command when a `commands` service is present;
- the `/timeline` RPC channel with the `edit` and `locale` methods when `connection` and `webServer` services are present;
- an interval report scheduler and a Todo mask for the agents it owns.

### When to choose it

Choose this bundle for sessions that run long multi-step work while a user follows progress through a client: the agent keeps a weighted task tree instead of a flat checklist, saved plans survive a Host restart, and timed reports summarize what changed. Keep `@game-agent/tool-todo` alone for short sessions or for compositions without durable session persistence, because the Timeline writing tools fail without it.

### Minimal configuration

The bundle row is the minimal configuration; set `config` fields on the same `id` to change the defaults below.

```yaml
- id: timeline-experimental
  name: '@game-agent/timeline'
```

Live fields are Loader volatile settings that Timeline reads at use time; the other fields are fixed for the plugin instance.

| Field | Type | Default | Live | Description |
|---|---|---|---|---|
| `reportsEnabled` | `boolean` | `true` | Yes | Generate new interval reports; saved reports remain readable when disabled |
| `intervalMs` | `number` | `900000` | Yes | Minimum elapsed time between base reports; integer from `60000` to `86400000` |
| `rollupFactors` | `number[]` | `[4, 4]` | Yes | Ratios between successive report periods; at most 4 entries, each greater than `1` and at most `10080`, fractions allowed; the rounded periods must strictly increase and stay between one minute and seven days |
| `language` | `string` | `'ui'` | Yes | Language for task-tree text, report summaries, and discussion replies: `ui` follows the app language, `chat` sets no language rule, or one of `en`, `zh-CN`, `ja`, `es`, `fr`, `de`, `ru`, `pt` |
| `progressDecimals` | `number` | `2` | Yes | Decimal places shown for task progress: `0`, `1`, `2`, or `3` |
| `segmentedProgress` | `boolean` | `true` | Yes | Show completed, active, pending or paused, and blocked work as weighted progress segments |
| `allowTodo` | `boolean` | `false` | Yes | Keep `todo_write` available when the agent preset provides it; when `false`, Timeline masks and guards it |
| `autoOpenSidebar` | `boolean` | `true` | Yes | Open the sidebar when the first task tree appears in a conversation |
| `reminderIterations` | `number` | `24` | Yes | Model requests in one turn without a successful `timeline_tasks` update before the maintenance reminder; positive integer up to `Number.MAX_SAFE_INTEGER` |
| `maxTasks` | `number` | `500` | No | Maximum tasks in one tree and in one `timeline_tasks` batch; integer from `1` to `1000` |
| `maxTrees` | `number` | `30` | No | Maximum trees in a session; integer from `1` to `100` |
| `maxConcurrent` | `number` | `2` | No | Maximum sessions running report operations at once; integer from `1` to `8` |
| `timeoutMs` | `number` | `120000` | No | Maximum time for one report attempt, including its format repair; integer from `1` to `600000` |
| `maxResponseBytes` | `number` | `65536` | No | Maximum bytes accepted from one report response; integer from `1` to `1048576` |
| `reportMaxTokens` | `number` | `4096` | No | Maximum model tokens in one report response, further capped by the model's default maximum; integer from `1` to `32768` |
| `reportReasoningEffort` | `string` | None | No | Optional reasoning effort id, at most 64 characters; a report fails before dispatch when the report model does not support it |
| `taskPrompt` | `string` | Built-in text in [`src/defaults.ts`](src/defaults.ts) | Yes | Task-writing guidance appended to the `timeline_tasks` description, not to the system prompt; at most 32768 characters, may be empty |
| `summaryPrompt` | `string` | Built-in text in [`src/defaults.ts`](src/defaults.ts) | Yes | Reporting focus for base reports and rollups; 1 to 32768 characters |
| `levelPrompts` | `string[]` | `[]` | Yes | Extra guidance per report level, added after `summaryPrompt`; at most 5 entries of at most 32768 characters each |

[`src/config.ts`](src/config.ts) defines `Config`, the cross-field report period check, and `liveConfig()`; [`src/policy.ts`](src/policy.ts) holds the fixed limits.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

- **Composition**: `apply()` wraps the Loader settings in `liveConfig()` and resolves `uiLanguage` from the `locale` settings preference, else the language the owner browser last reported over RPC, else the process locale; unsupported languages fall back to `en`. It registers the `timeline` projection, constructs `TimelineStorage`, and installs the tools, delegation masks, command, guidance, reminders, and report scheduler. `planningOwner()` compares the `timeline_tree` definition an agent sees with this installation's own, so a root and a scoped installation never both manage one agent.
- **Durable records**: each change is a `plugin:timeline/*` session record (`tree`, `select`, `import`, `import-ready`, `remove`, `annotation`, `reply`, `delivery`, `priority`, `report`, `request`, `failure`). `TimelineStorage.append()` queues writes per session, derives the record from the latest state, folds it through the projection to reject changes the projection would ignore, appends it, and flushes session persistence before resolving; a failed flush surfaces as `TIMELINE_PERSISTENCE`. The projection keeps the last 64 tool call IDs, so a retried call returns its original result instead of applying twice.
- **Task semantics**: `patchTasks()` validates a whole batch before anything is saved; unknown parents, cycles, duplicate IDs, completed units above the total, completed units on pending tasks, and status or progress edits on groups fail the batch. A task with non-retired children is a group: its progress is the mean of child progress weighted by `weight`, capped at `0.9999` until every child is done, and its status is `done` when all children are done, else the first of `active`, `blocked`, `paused`, `pending` found among them. Each fold that changes a task appends a revision to its internal history, with `details` kept only as a 400-character preview; tool results omit this history.
- **Guidance and reminders**: `timeline:state` caches its text per request signal, so one turn keeps one plan snapshot. Reminders count distinct agent steps per turn and reset the count after a successful `timeline_tasks` result. Storage emits `timeline/priority` after it flushes a user priority change that enters or leaves `P0`; reminders then inject one notice per running owner agent after a 750 ms debounce, removing an earlier notice that is still queued.
- **Todo replacement and delegation**: while `allowTodo` is `false`, each owned agent with available storage that inherits `todo_write` from its parent scope gets a `deny` restriction, and a tool guard rejects any remaining `todo_write` call with `TIMELINE_TOOL_UNAVAILABLE`. Agents whose session origin is `subagent` are workers: the five planning tools are denied the same way, they receive worker guidance and delegation references, and neither reminders nor reports run for them. User forks are not workers and keep their own planning tools.
- **Interval reports**: for each owned non-worker agent, the scheduler arms a one-minute timer only while the agent is running, so an idle session catches up at its next turn. It captures the main model request from the `llm/stream` call that has no `purpose` and carries the agent's request signal. A base report is due when `intervalMs` has elapsed since the previous base report and the session recorded tool calls or turn time since then; an interval without new tool calls saves fixed no-activity text in the Timeline language (the app language when `language` is `chat`) without a model query. Level `n` rolls up unconsumed level `n-1` reports once its period (`intervalMs` multiplied in turn by the first `n` rollup factors, rounded) has elapsed. At most `maxConcurrent` sessions run report operations at once, each attempt is bounded by `timeoutMs`, and a failed level retries one minute later while the agent is running. The request is saved as `plugin:timeline/request` before dispatch, storing only the messages after the shared session prefix; a failure is saved as `plugin:timeline/failure`, whose message becomes the view's `error` until the next report is saved. Turning `reportsEnabled` off aborts in-flight reports without recording a failure.
- **Client edits and checkpoints**: the `/timeline` RPC channel accepts `edit` and `locale` only from an `owner` principal; other callers get `timeline/forbidden`, and failed requests return `timeline/request-failed`. `edit` takes one of six actions: `annotate` saves a discussion on a tree, task, or report; `priority` sets `P0` to `P3` or clears it; `control` saves a pause or continue request as a discussion whose outcome the projection reconciles against the plan (`applied`, `completed`, `unavailable`, `answered`, `superseded`); `delivery` records whether the agent accepted a control request; `import` and `remove` run inside `agent.runMaintenance()`. An import validates a `game-agent-timeline-tree` version 1 checkpoint through the same task rules, derives the tree ID from the checkpoint content (or from the request ID with `copy`) so a repeated import reopens the existing tree, pauses leaves that were active, and writes a prepared record followed by a ready marker so a partial import is never published; with `continue` it queues a user message asking the agent to resume. Removing a tree after the conversation has started tells the agent with a user message. The `/timeline` command reads a checkpoint file through the agent's `fs` service and calls the same import path.
- **Forks**: a forked session replays the parent's Timeline records up to the fork point under its own session ID, except reports and report failures, then drops retry receipts and pending or answered control requests; activity timing starts fresh.
- **Browser surfaces**: the Client entry registers the sidebar, composer dock, and task receipt through the existing services. Its `plugins.item` settings contribution renders `summary` or `page` and follows the Host namespace through `configForms.whileServed`. Settings writes preserve the accepted revision; request failures retain drafts. The first new tree auto-opens the sidebar only when `autoOpenSidebar` is accepted and the viewport is wider than 768 px; the dock remains available in narrow windows. Checkpoint export uses `Checkpoint.fromTree()` in the browser, while import, removal, priorities, discussions, and pause/continue requests use the existing owner-only Host channel.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `name`, `inject`, `Config` re-export, and `apply()` wiring |
| [`src/config.ts`](src/config.ts) | Settings schema, report period check, and `liveConfig()` |
| [`src/defaults.ts`](src/defaults.ts) | Default `taskPrompt` and `summaryPrompt` text |
| [`src/policy.ts`](src/policy.ts) | Minute floor, prompt limit, default cadence, seven-day history window, discussion cap, output languages, and fixed texts |
| [`src/periods.ts`](src/periods.ts) | Activity ranges, report periods and their validation, and duration formatting |
| [`src/records.ts`](src/records.ts) | Task, tree, report, discussion, and receipt schemas; `plugin:timeline/*` record declarations |
| [`src/tasks.ts`](src/tasks.ts) | `patchTasks()`, revision history, priorities, and progress measurement |
| [`src/receipts.ts`](src/receipts.ts) | Change receipt for one `timeline_tasks` batch |
| [`src/projection.ts`](src/projection.ts) | `timeline` session projection, record folding, fork inheritance, and activity retention |
| [`src/storage.ts`](src/storage.ts) | `TimelineStorage` (`ctx.timeline`): serialized writes, user edits, import and remove, and the RPC handler |
| [`src/protocol.ts`](src/protocol.ts) | RPC channel and method names; edit request and result schemas |
| [`src/controls.ts`](src/controls.ts) | Pause and continue request overlap and reconciliation |
| [`src/checkpoint.ts`](src/checkpoint.ts) | Portable checkpoint format, its 2 MiB bound, and import restore |
| [`src/tools.ts`](src/tools.ts) | The five model-facing tools |
| [`src/guidance.ts`](src/guidance.ts) | Planning section, turn-start plan context, and Todo masking |
| [`src/reminders.ts`](src/reminders.ts) | Maintenance reminder context and `P0` priority notices |
| [`src/delegation.ts`](src/delegation.ts) | Planning ownership, worker detection, delegation context, and worker tool masks |
| [`src/reports.ts`](src/reports.ts) | Report scheduler, rollups, and main request capture |
| [`src/summary.ts`](src/summary.ts) | One tool-free report query, request recording, response bounds, and format repair |
| [`src/prompt.ts`](src/prompt.ts) | Report style text and summary parsing |
| [`src/command.ts`](src/command.ts) | `/timeline` checkpoint import command |
| [`src/error.ts`](src/error.ts) | `TimelineError` and argument parsing |
| [`game-agent.patch.yml`](game-agent.patch.yml) | Bundle patch inserting `timeline-experimental` |
| [`package.json`](package.json) | Declares `gameAgent.bundle.patch`, the browser module injection, and Host, Client, patch, and locale exports |
| [`src/client/index.ts`](src/client/index.ts) | Browser surfaces, locale synchronization, owner actions, and served-namespace settings registration |
| [`src/client/Settings.tsx`](src/client/Settings.tsx) | Plugins card summary and the full settings editor |
| [`src/client/Panel.tsx`](src/client/Panel.tsx) | Session-owned task-tree, report, history, and detail navigation |
| [`src/client/TaskDock.tsx`](src/client/TaskDock.tsx) | Composer progress strip |
| [`src/client/TreeTransfer.tsx`](src/client/TreeTransfer.tsx) | Browser checkpoint export and Host-backed import/removal |
| [`src/client/timeline.css`](src/client/timeline.css) | Original Timeline layout using the current semantic tokens |
| [`tsdown.config.ts`](tsdown.config.ts) | Shared Client bundle preset; `lib/client.js` is the browser module-loader artifact |
| [`locale/en.json`](locale/en.json) | Plugin title and description; seven translations sit beside it, and detailed usage stays in this README |

The report scheduler in `src/reports.ts`, the auxiliary-call mechanism in `src/summary.ts`, and the report roles in `src/prompt.ts` are adapted from kermanx's progress-check plugin (MIT).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`packages/experimental/`](../README.md) — group overview of experimental packages.
- [`@game-agent/tool-todo`](../../todo/tool-todo/README.md) — the checklist tool Timeline masks while `allowTodo` is `false`.
- [`@game-agent/tools`](../../core/tools/README.md) — registry, restrictions, and guards behind the planning tools and masks.
- [`@game-agent/system-prompt`](../../core/system-prompt/README.md) — sections and context snapshots that carry Timeline guidance.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — projection registration and delivery of the `timeline` view.
- [`@game-agent/subagent`](../../subagent/subagent/README.md) — delegated worker sessions whose origin is `subagent`.
- [`@game-agent/commands`](../../interaction/commands/README.md) — the slash command registry behind `/timeline`.

-----

<a id="model-experience"></a>
## Model Experience

### Planning guidance and turn context

#### What the model sees

A `## Task planning with Timeline` system section (`timeline:planning`, order 120) tells the agent to reuse or start a tree before multi-step work, update leaves with `timeline_tasks` at checkpoints, call `timeline_pull` before a final answer on planned work, and own the shared tree when delegating. When `language` resolves to a fixed language, the section adds a rule that applies only to Timeline task-tree content. Delegated workers get a `## Shared task planning` section instead, which tells them to report assigned tree and task IDs, results, and blockers to their parent.

At turn start, the `timeline:state` context reads `Current Timeline plan (turn-start state, not a new request):` followed by JSON: the selected tree ID; each tree's ID, title, derived status, and unfinished leaf count; for the selected tree, up to 12 unfinished leaves in priority order with notes cut to 160 characters and their ancestor groups; user-prioritized eligible leaves; and up to 12 open discussions with a handling instruction. The context is empty when there are no trees and no open discussions, and it is a fixed notice to continue ordinary work when storage is unavailable. Workers see delegation references (parent session, plan owner, current tree) instead.

After `reminderIterations` model requests in one turn without a successful `timeline_tasks` result, the `timeline:maintenance` context adds a one-line task progress checkpoint. When a user priority edit enters or leaves `P0`, a running owner agent receives a `Timeline priority update` user message that lists eligible prioritized tasks.

#### Token effect

The manager section adds about 150 words to every request. The plan preview grows with the selected tree up to its 12-item caps, plus one short entry per other tree; the maintenance line and priority notice appear only when triggered.

#### KV Cache effect

The section text changes only when the resolved Timeline language changes, which changes the system prefix. The plan preview is captured once per turn and enters the transcript as a user-role context message, so edits within a turn do not rewrite earlier request content. Toggling `allowTodo` adds or removes `todo_write` in the owned agents' tool lists.

### `timeline_tree`

#### What the model sees

`timeline_tree({ action: 'start' | 'select', id?, title?, description? })`. `start` takes a required title of 1 to 120 characters and an optional description of at most 320, rejects an `id`, and creates and selects a tree whose ID the Host derives from the tool call ID; it fails once the session holds `maxTrees` trees. `select` takes only an existing `id`. The result is JSON `{ activeTree, trees: [{ id, title }] }`.

#### Token effect

One small schema in every request; each result lists the ID and title of every tree in the session.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### `timeline_tasks`

#### What the model sees

`timeline_tasks({ tree?, tasks: [{ id, parent?, title?, description?, status?, done?, weight?, note?, details?, subtree? }] })` patches one tree, by default the selected one, atomically and selects it. Task IDs have 1 to 80 characters; new tasks need a title of 1 to 120 characters; `description` allows 320 characters, `note` 400, and `details` 4000. `status` is one of `pending`, `active`, `paused`, `blocked`, `done`, `retired`; `done` is `[completed, total]` and sets `pending`, `active`, or `done` when `status` is omitted; `weight` is a positive relative effort among siblings, default `1`; `subtree: true` is valid only with `status: 'retired'`. A `note` is required when an update to an existing task sets `status`, `done`, `parent`, or `weight`, and when a task enters `paused`, `blocked`, or `retired`; a group never accepts `done` and accepts `status` only to retire it with `subtree: true`. When `taskPrompt` is not empty, the description ends with `Task writing guidance:` and that text. The result is JSON `{ tree, progress, priorities }`, where `progress` is the tree's `{ progress, status }` or `null` and `priorities` lists up to 12 user-prioritized active or pending leaves across trees. A change receipt with at most six task previews reaches the client as presentation metadata, not as result text.

#### Token effect

The largest of the five schemas plus the `taskPrompt` text in every request; each call adds its batch and a short JSON result.

#### KV Cache effect

The schema is stable while `taskPrompt` is unchanged. Editing `taskPrompt` changes only this tool's description; other tool schemas and the system sections stay unchanged.

### `timeline_pull`

#### What the model sees

`timeline_pull({ tree?, limit? })` reads one tree, by default the selected one, without selecting it. The result is JSON `{ tree, next, counts, tasks, total, hasMore }`, plus `error` when the last report failed. `next` is `work` while active or pending leaves remain, `recheck-blocked` when only blocked leaves remain, then `paused`, `done`, or `plan` for an empty or missing tree. `tasks` lists candidate leaves by effective user priority, active before pending; paused leaves are counted but never suggested. `limit` ranges from 1 to `maxTasks` and defaults to 12 or `maxTasks`, whichever is smaller.

#### Token effect

One small schema; each result is bounded by `limit` and carries no task details.

#### KV Cache effect

The schema text embeds `maxTasks`, which is fixed for the plugin instance, so the schema stays in the stable request prefix.

### `timeline_read`

#### What the model sees

`timeline_read({ tree?, task?, report?, annotation?, status?, limit? })` never changes the selection. With `report` or `annotation` alone it returns one saved report with its discussions, or one discussion with its tree, task, or report context. With `status` or `limit` it returns a leaf list (`unfinished` by default, `limit` 1 to 50, default 12) with open discussion counts and cannot be combined with `task`. Otherwise it returns the selected or named tree with every task, including `details`, or only the named `task` with a tree summary, together with the list of trees, the report count and the three most recent reports, the matching discussions, and the last report error.

#### Token effect

One small schema. A full read grows with the tree because it includes every task's details; status queries and single-item reads stay small.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### `timeline_reply`

#### What the model sees

`timeline_reply({ id, text })` saves one reply of 1 to 4000 characters to a discussion; a saved reply cannot be replaced, and repeating the same text is accepted. The description tells the agent to record a requested pause or continue on the affected leaves before confirming it. The result is JSON `{ annotation, resolved: true }` for a discussion, or `{ annotation, replied: true, planState }` for a pause or continue request, where `planState` is the reconciled outcome or `unconfirmed`.

#### Token effect

One small schema; each call adds the reply text and a one-line result.

#### KV Cache effect

The schema is fixed while the plugin is mounted, so it stays in the stable request prefix.

### Interval reports

#### What the model sees

Each report is a separate request with purpose `timeline-report` on the main agent's model route. A base report copies the captured main request's string system prompt and messages, without tool definitions, and appends one user message: the period in ISO time, `summaryPrompt` as the reporting focus, the level prompt, the fixed report style with its JSON shape `{ progress, uncertainties, userActions }`, an optional language rule, and the previous base summary for comparison. A rollup sends the report style as its system prompt and one user message with the child summaries. The response must be JSON with 1 to 4 `progress` lines and at most 2 `uncertainties` and 2 `userActions`, each line at most 320 characters (160 for Chinese or Japanese) without newlines or backticks. An invalid response gets one repair request that contains only the draft and the validation issue; a response that calls a tool fails the report.

#### Token effect

A base report with new tool calls re-sends the captured main conversation as input plus a short question, and its response is bounded by `reportMaxTokens` and `maxResponseBytes`. Rollups send only child summaries. Intervals without new tool calls make no request.

#### KV Cache effect

Report requests run outside the main conversation and never append to or rewrite it, so the main request prefix is unaffected.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

Current behavior verified in the sources under `src/` and the tests under `tests/`:

- **Opt-in browser artifacts**: the default Web composition does not mount Timeline. The overlay needs the built Web frontend and this package's Client artifact; headless compositions have no browser panel.
- **Settings namespace is fixed**: the browser reads `timeline-experimental`. Renaming the Host row does not remap that namespace; its Plugins card is registered only while the shared describe mirror contains that namespace.
- **Display metadata is text-only**: locale resources provide titles and descriptions without separate detail pages. The package icon is intentionally absent; the current settings card uses a text label, and the sidebar uses its own Client icon.
- **Browser certification is separate**: all 11 Client spec files are present, including settings, requests, disposal, failure, scrolling, and checkpoint cases; this package change does not supply a deployed or recorded-session Web end-to-end run.
- **Durable persistence required**: `timeline_tree`, `timeline_tasks`, and `timeline_reply` fail with `TIMELINE_PERSISTENCE`, and client edits fail, unless the session persistence backend acknowledges a flush; a report whose flush is not acknowledged is never dispatched.
- **Size caps**: at most `maxTrees` trees (up to 100) per session and `maxTasks` tasks (up to 1000) per tree and per batch; at most 512 discussions per session; a tree record above 2 MiB serialized is rejected; checkpoint files are limited to 2 MiB, 1000 tasks, and 10000 discussions.
- **Report retention**: the live view keeps reports that end within seven days of the newest report end, at most 50400 of them; older reports stay only in the session log.
- **Report scheduling**: reports run only while the owner agent is running and catch up at the next turn after idle time; subagent sessions never get their own reports. A failed level retries one minute later and its message stays in the view's `error` until a later report saves.
- **Reminder scope**: the stale-plan count restarts at every turn, so the maintenance reminder appears only after `reminderIterations` model requests inside one turn.
- **Masking gaps**: an explicit agent-local `todo_write` or planning tool override stays in the tool list; the guard denies its calls with `TIMELINE_TOOL_UNAVAILABLE` instead.
- **Control confirmation**: pause and continue outcomes reflect recorded plan state, never external side effects; a new request on an overlapping target within two minutes of a pending one reuses that pending request.
- **Command preconditions**: `/timeline @file` imports only while the agent is idle and needs an `fs` service on the agent; with no input it returns only usage text.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
