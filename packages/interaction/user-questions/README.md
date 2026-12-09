---
description: "Structured user-question capability seam (ctx.userQuestions) with session projection state, timed foreground waits, and Remote answering."
kind: "package-reference"
---

# @game-agent/user-questions

English | [中文](README.zh.md)

## Summary

`@game-agent/user-questions` provides `UserQuestionService` (`ctx.userQuestions`), decoupling question tools (`@game-agent/tool-ask-user`) from how UI hosts present and collect human answers. It dispatches scoped `user-questions/request` waterfalls with a stable `requestId` for Remote redelivery, tracks pending vs settled questions in durable session projections (`projection.ts`), supports foreground timed waits (`TimedQuestionWait`), can answer an unattended blocking ask automatically after `Config.timeoutMs`, and exposes Remote answering via `./typert` / `./remote`.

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

### When to choose it

Mount `@game-agent/user-questions` whenever enabling interactive human clarification tools (`@game-agent/tool-ask-user`) or web/terminal question prompts. Subscribe UI answerers to `user-questions/request` or invoke `ctx.userQuestions.answer(...)` over Typert remotes. Set `timeoutMs` when nobody may be there to answer, as for a long-running unattended agent, so a blocking ask settles instead of stalling.

### Minimal configuration

`@game-agent/user-questions` exports `UserQuestionService` as default; both `Config` fields in [`src/index.ts`](src/index.ts) are optional:

```yaml
- id: user-questions
  name: '@game-agent/user-questions'
  config:
    timeoutMs: 120000
    onTimeout: recommended
```

| Field | Default | Purpose |
|---|---|---|
| `timeoutMs` | none | Milliseconds a blocking `ask()` waits; on expiry the answerers' signal aborts. Timed asks keep their own wait. Omitted means no deadline |
| `onTimeout` | `'skip'` | `'recommended'` selects options whose label ends in `(Recommended)` or `（推荐）`, `'first'` the first option, `'skip'` an empty selection, `'fail'` rejects `ASK_TIMED_OUT`. An approval intent answers its reject label; a plan review applies the rule without its approve label |

An automatic answer carries `auto: 'timeout'`. `isRecommendedLabel` (`./types`) is the shared suffix test.

See [`src/index.ts`](src/index.ts) for `ask`, `askTimed`, and `answer`, and [`src/types.ts`](src/types.ts) for client-safe request/projection DTOs (`./types`).

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

This section explains how the package realizes the behavior above; the observable contract is covered in [Use this package](#use-this-package).

### Design concept

Pending and settled questions are folded from durable tool events (`foldUserQuestions` in `projection.ts`) so reconnecting web clients see accurate unresolved prompts without separate database tables. `ask` and `askTimed` coordinate in-flight waits via `TimedQuestionWait` and `queuedReplies` while `user-questions/request` scopes dispatch to listeners owning the requesting agent (`@game-agent/scope`).

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `UserQuestionService` (`ctx.userQuestions`), `ask`/`askTimed`/`answer`, the blocking-ask deadline, Remote handlers |
| [`src/auto-answer.ts`](src/auto-answer.ts) | `autoAnswer`: the `onTimeout` rule applied to an expired batch |
| [`src/projection.ts`](src/projection.ts) | `foldUserQuestions` and `userQuestionProjectionDefinition` session state fold |
| [`src/timed-wait.ts`](src/timed-wait.ts) | `TimedQuestionWait` foreground wait tracking before UI claim |
| [`src/types.ts`](src/types.ts) | Client-safe option, answer, `isRecommendedLabel`, and `user-questions/request` waterfall types (`./types`) |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`interaction/`](../README.md) — group overview of interactive human seams.
- [`@game-agent/tool-ask-user`](../tool-ask-user/README.md) — model-facing `ask_user_question` consumer over `ctx.userQuestions`.
- [`@game-agent/session-projection`](../../session/session-projection/README.md) — host projection service maintaining pending/settled question state.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/tool-ask-user` forwarding collected human answers (`AskUserQuestionAnswer`) as tool results; `ctx.userQuestions` itself injects no system prompts or tools.

#### KV Cache effect

This service stores structured question folds asynchronously without modifying system prefixes, leaving KV Cache reuse untouched.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

Interactive question resolution relies on host listener and projection composition:

- Without `timeoutMs`, an unanswered blocking `ask()` throws `UserQuestionError` when no listener handles `user-questions/request`, or stalls while a forwarding listener waits for a client that never answers.
- Durable projection recovery assumes sessions record `ask_user_question` tool events through `@game-agent/session-projection`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
