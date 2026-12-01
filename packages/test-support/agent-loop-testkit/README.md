---
description: "Test fixtures and service stubs for running isolated agent-loop tests without live LLM providers or full game transports."
kind: "package-library"
---

# @game-agent/agent-loop-testkit

English | [中文](README.zh.md)

## Summary

`@game-agent/agent-loop-testkit` provides Vitest fixtures and dependency stubs (`mountAgentLoopTestDependencies`, `mountAgentLoopTestRig`, `createInboxStub`, `unsupportedInbox`, `unsupportedModel`, and `provideWorkingDirectoryFixture`) for exercising `@game-agent/agent-loop` in isolation. Test suites import it to mount deterministic inbox, model, and workspace dependencies in a lightweight kernel container. It is test-only tooling and exports no production runtime plugin.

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

### When to use it

Use `@game-agent/agent-loop-testkit` in unit and integration tests for `@game-agent/agent-loop` or packages built directly on top of the turn loop when you want explicit control over queued inbox inputs, stubbed model streams, and temporary working directories.

### Entry point

Call `mountAgentLoopTestRig(root)` (or `mountAgentLoopTestDependencies`) in a test setup block to wire stub services into a fresh kernel container; check [`src/index.ts`](src/index.ts) for exact parameter and return types.

```ts
import { mountAgentLoopTestRig, createInboxStub } from '@game-agent/agent-loop-testkit'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Each test dependency is split into a dedicated module so callers can compose either the full rig or single stubs cleanly.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Exports `mountAgentLoopTestDependencies`, `mountAgentLoopTestRig`, and re-exports stub builders |
| [`src/inbox.ts`](src/inbox.ts) | Implements `createInboxStub` and `unsupportedInbox` |
| [`src/model.ts`](src/model.ts) | Implements `unsupportedModel` and model stub helpers |
| [`src/working-directory-fixture.ts`](src/working-directory-fixture.ts) | Implements `provideWorkingDirectoryFixture` for isolated workspace paths |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Core Agent Loop Package](../../core/agent-loop/README.md) — runtime under test.
- [Testing Guide](../../../docs/testing.md) — repository test layout and fixture conventions.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/agent-loop-testkit` is a test harness that stubs model and inbox dependencies rather than formatting live prompts.

#### KV Cache effect

Test stubs bypass live provider inference and have no effect on production KV caching.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Intended solely for `test` environments; production runtimes must mount real `llm`, `inbox`, and `workingDirectory` services.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
