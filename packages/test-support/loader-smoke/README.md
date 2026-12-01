---
description: "Smoke-test harness that boots example launches and verifies single agent turns against live or mock endpoints."
kind: "package-library"
---

# @game-agent/loader-smoke

English | [中文](README.zh.md)

## Summary

`@game-agent/loader-smoke` provides `runLoaderSmoke`, `runFixtureTurn`, `resolveExampleMode`, `resolveExampleLaunch`, `EXAMPLE_MODE_ENV`, and `LOADER_SMOKE_TEST_TIMEOUT_MS` to verify that packaged CLI/kernel examples boot and complete fixture turns cleanly. Smoke test suites call it against compiled or mock-backed example configurations before release or PR merge.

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

Use `@game-agent/loader-smoke` in example boot verification suites to test `examples/` launchers end-to-end; use `@game-agent/session-snapshot` when asserting full multi-step ACP transcript snapshots.

### Entry point

Call `runLoaderSmoke` or `runFixtureTurn` inside a Vitest test configured with `LOADER_SMOKE_TEST_TIMEOUT_MS`; see [`src/index.ts`](src/index.ts) for option and result contracts.

```ts
import { runLoaderSmoke, resolveExampleMode } from '@game-agent/loader-smoke'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Launch resolution and single-turn execution are factored cleanly into two modules under `src/`.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | `LOADER_SMOKE_TEST_TIMEOUT_MS`, `EXAMPLE_MODE_ENV`, `resolveExampleMode`, `resolveExampleLaunch`, `runLoaderSmoke` |
| [`src/agent-turn.ts`](src/agent-turn.ts) | `runFixtureTurn` implementation for executing a single smoke turn |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Examples Directory](../../../examples/README.md) — example bundles launched by smoke tests.
- [Testing Guide](../../../docs/testing.md) — smoke gate requirements in repository checks.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/loader-smoke` drives booted example configurations in smoke tests rather than constructing prompts or tool schemas directly.

#### KV Cache effect

Smoke runs execute short one-turn fixtures typically backed by local mock endpoints and do not manage long-lived KV caches.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Timeout budgets depend on `LOADER_SMOKE_TEST_TIMEOUT_MS` and cold-start build output being current (`pnpm build`).

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
