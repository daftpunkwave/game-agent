---
description: "Optional browser Statistics view for per-turn and per-step context, timing, cache, tool costs, and recorded event markers."
kind: "package-reference"
---

# @game-agent/experimental-client-ui-stats

English | [中文](README.zh.md)

## Summary

`@game-agent/experimental-client-ui-stats` adds an optional Statistics conversation view beside Chat and Trajectory. Turn rows expand into steps showing prompt and output tokens, cache reuse, first-token latency, model and tool time, output speed, and time-composition bars. The view loads older history through shared Session paging and can display recorded compaction, retry, approval, and context-change markers. It reads existing Session events, projections, and prompt images; its Host entry is empty and it adds no model tool or prompt.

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

Statistics is not mounted by the default Web composition. Install it as a dependency resolvable from the selected profile before using a package-name overlay; building a workspace checkout alone does not add it to the shipped CLI's dependency graph. After building the Web frontend and browser plugin artifacts, save this patch list as `stats.patch.yml` and boot the `web` profile with it:

```yaml
- id: ui-stats
  name: '@game-agent/experimental-client-ui-stats'
```

```sh
pnpm game-agent --profile web --patch ./stats.patch.yml --no-open
```

Open the Host's printed access URL, select a Session, and choose Statistics in the conversation view selector. Removing the overlay removes the view. No configuration fields exist. The browser requires `slots`, `sessions`, `uiConversation`, and `locale`, all supplied by the existing Web composition.

### Current dependencies

| Dependency | Current role |
|---|---|
| `@game-agent/client-ui-primitives` | Table controls, hover previews, Markdown, and the shared image viewer |
| `@game-agent/llm` | Message text and first-token timing contracts and folds |
| `react` (`^18.2.0`) | Browser rendering and view state |
| `@game-agent/kernel` | Shared plugin identity and disposable registration |
| Session, Conversation, compaction, retry, approval, stats, token-meter, and PTC workspace contracts | Type-only event and projection integration through declared entries |
| `@game-agent/client-test-runtime`, `@testing-library/react` (`^16.1.0`), `react-dom` (`^18.2.0`) | Development-only source tests and browser fixtures |

The package does not depend on an agent-team implementation. Two recorded team-message fixtures use a test-local `MessageSourceMap` declaration; recognizing a recorded trigger label does not implement team messaging.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Six Conversation Definitions produce the `stats` target: step metrics, waking prompts, turn-end markers, Code-Mode root-call contexts, compaction transactions, and non-step events. Their turn and step coordinates come from the assembler's match locations, so paging and concurrent Sessions do not share mutable attribution state. The view-target builder folds published nodes into ordered turns. The plugin caches sources and pending older-page requests per existing `SessionBinding`; each mounted view owns its cancellation signal, so reopening the same cached binding can still page. Unmount cancels only view-owned waiting and UI callbacks, not a shared page already in flight. A fulfilled page with a Session history error is reported as a retryable failure before considering live snapshot growth; plugin disposal removes its registrations.

The footer controls whole-session totals, optional event rows, context deltas, and the turn context basis. Latest context uses a turn's last measured step; cumulative context sums its measured steps. When both `sessionStats` and `tokenUsage` projections are present, totals cover the whole Session; otherwise they cover the loaded window. Event and compaction rows are excluded from step sums. Tool durations remain summed in the numeric column while time bars use non-overlapping paired intervals. Code-Mode dispatches keep complete counts, errors, output sizes, and merged time ranges separately from the twelve-call detail limit; truncating displayed details never truncates aggregate facts. Durable prompt images load through `uiConversation.imageUrl`, whose existing Session cache owns their URLs.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Empty discovery-only Host entry |
| [`src/client/index.ts`](src/client/index.ts) | Dictionaries, view registration, shared paging, and image loading |
| [`src/client/stats-definition.ts`](src/client/stats-definition.ts) | Six event Definitions and publication |
| [`src/client/stats-fold.ts`](src/client/stats-fold.ts) | Step folding, tool pairing, and bounded detail payloads |
| [`src/client/stats-aggregate.ts`](src/client/stats-aggregate.ts) | Turn aggregation and root-call attribution |
| [`src/client/stats-compaction.ts`](src/client/stats-compaction.ts) | Compaction transaction rows |
| [`src/client/stats-event.ts`](src/client/stats-event.ts) | Non-step event metrics |
| [`src/client/stats-totals.ts`](src/client/stats-totals.ts) | Whole-session projection totals |
| [`src/client/stats-snapshot-builder.ts`](src/client/stats-snapshot-builder.ts) | Incremental view snapshots |
| [`src/client/StatsView.tsx`](src/client/StatsView.tsx) | Scrollport, older-page state, and footer |
| [`src/client/StatsTable.tsx`](src/client/StatsTable.tsx) | Turn, step, event, tool, answer, and image presentation |
| [`src/client/stats.module.css`](src/client/stats.module.css) | Statistics layout and styling |

`./client` exports `src/client/index.ts` under the source condition, `lib/client-face/client/index.d.ts` for types, and `lib/client.js` for the browser module loader. [`tsdown.config.ts`](tsdown.config.ts) uses the shared Client bundle preset; the Host entry remains plain compiler output. Five Client spec files cover folding, aggregation, formatting, projections, paging, failure states, and rendered interactions.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/client-ui-conversation`](../../client/ui-conversation/README.md) — view targets and event Definitions.
- [`@game-agent/client-ui-trajectory`](../../client/ui-trajectory/README.md) — the complementary raw event ledger.
- [`@game-agent/session-stats`](../../session/session-stats/README.md) — whole-session timing and step projections.
- [`@game-agent/token-meter`](../../llm/token-meter/README.md) — whole-session token usage.

-----

<a id="model-experience"></a>
## Model Experience

None, as the Host entry is empty and the browser only reads and presents existing Session state.

#### KV Cache effect

None; this package constructs no model request and mutates no prompt.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- **Opt-in browser feature**: default Web and headless profiles do not enable Statistics; browser artifacts are required for its overlay.
- **Missing measurements stay unknown**: a window that starts mid-step cannot recover start-dependent timing. Inner dispatches without their recorded start cannot gain an invented duration.
- **Older-page requests share the Session**: the result is `grew`, `exhausted`, or `retry`. An in-flight page owned by another view remains retryable, and a cancelled view does not initiate a new read after opening.
- **No whole-session wall projection**: whole-session total time substitutes model time plus summed tool time; overlapping tools can make that sum exceed wall time. Missing projections use labelled window totals.
- **Bounded details**: each step lists up to 12 calls, keeps at most 16,000 result characters per call and 48,000 per step, and bounds edit text and raw arguments separately. The initial step list is limited to 24 before its show-all control.
- **Recorded triggers only**: team and automation labels describe existing messages; this package creates no team, automation, or messaging feature.
- **Source tests are not browser certification**: the package includes its five source spec files, not a recorded-session or deployed Web end-to-end scenario.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
