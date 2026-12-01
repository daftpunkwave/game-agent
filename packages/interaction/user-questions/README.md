---
description: "Structured user-question capability seam (ctx.userQuestions) with session projection state, timed foreground waits, and Remote answering."
kind: "package-reference"
---

# @game-agent/user-questions

English | [中文](README.zh.md)

## Summary

`@game-agent/user-questions` provides `UserQuestionService` (`ctx.userQuestions`), decoupling question tools (`@game-agent/tool-ask-user`) from how UI hosts present and collect human answers. It dispatches scoped `user-questions/request` waterfalls, tracks pending vs settled questions in durable session projections (`projection.ts`), supports foreground timed waits (`TimedQuestionWait`), and exposes Remote answering via `./typert` / `./remote`.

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

Mount `@game-agent/user-questions` whenever enabling interactive human clarification tools (`@game-agent/tool-ask-user`) or web/terminal question prompts. Subscribe UI answerers to `user-questions/request` or invoke `ctx.userQuestions.answer(...)` over Typert remotes.

### Minimal configuration

`@game-agent/user-questions` exports `UserQuestionService` as default with empty schema `Config = z.object({})` in [`src/index.ts`](src/index.ts):

```ts
import UserQuestionService from '@game-agent/user-questions'

ctx.plugin(UserQuestionService)
```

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
| [`src/index.ts`](src/index.ts) | `UserQuestionService` (`ctx.userQuestions`), `ask`/`askTimed`/`answer`, Remote handlers |
| [`src/projection.ts`](src/projection.ts) | `foldUserQuestions` and `userQuestionProjectionDefinition` session state fold |
| [`src/timed-wait.ts`](src/timed-wait.ts) | `TimedQuestionWait` foreground wait tracking before UI claim |
| [`src/types.ts`](src/types.ts) | Client-safe option, answer, and `user-questions/request` waterfall types (`./types`) |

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

- Unanswered blocking `ask()` calls throw `UserQuestionError` or stall if no listener handles `user-questions/request` and `answer()` is never called.
- Durable projection recovery assumes sessions record `ask_user_question` tool events through `@game-agent/session-projection`.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
