---
description: "ACP snapshot test suite harness that launches test agents, normalizes logs, redacts IDs, and captures workspace diffs."
kind: "package-library"
---

# @game-agent/session-snapshot

English | [中文](README.zh.md)

## Summary

`@game-agent/session-snapshot` exports `defineAcpSnapshotSuite`, `launchAcpTestAgent`, `runScenario`, `parseSnapshotManifest`, `normalizeSessionLog`, `redactSessionSnapshotIds`, and `captureWorkspaceSnapshot` for full ACP session regression testing. Suites pair it with `@game-agent/llm-replay` to verify deterministic multi-turn transcripts and workspace state changes.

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

Use `@game-agent/session-snapshot` when regression-testing complete ACP sessions, manifest-driven scenarios, normalized transcripts, and workspace file outputs; use `@game-agent/tool-testkit` for isolated single-tool assertions.

### Entry point

Define a manifest-backed regression suite via `defineAcpSnapshotSuite`; check [`src/index.ts`](src/index.ts) and [`src/suite.ts`](src/suite.ts) for scenario hooks and redaction rules.

```ts
import { defineAcpSnapshotSuite, parseSnapshotManifest } from '@game-agent/session-snapshot'
```

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

Agent launching, manifest parsing, ID redaction, session file capture, and workspace snapshotting live in focused modules under `src/`.

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Public exports across suite runner, normalization, and capture modules |
| [`src/suite.ts`](src/suite.ts) | `defineAcpSnapshotSuite` and `runScenario` orchestration |
| [`src/launcher.ts`](src/launcher.ts) | `launchAcpTestAgent` subprocess wiring |
| [`src/manifest.ts`](src/manifest.ts) | `parseSnapshotManifest` parser and scenario validator |
| [`src/normalize.ts`](src/normalize.ts) | `normalizeSessionLog` transcript normalization |
| [`src/identity.ts`](src/identity.ts) | `redactSessionSnapshotIds` deterministic ID scrubbing |
| [`src/workspace.ts`](src/workspace.ts) | `captureWorkspaceSnapshot` workspace state diffing |
| [`src/session-files.ts`](src/session-files.ts) | Session JSONL artifact reader helpers |
| [`src/rig.ts`](src/rig.ts) | Test environment setup and teardown helpers |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [LLM Replay Package](../llm-replay/README.md) — deterministic stream replay paired with snapshot scenarios.
- [Testing Guide](../../../docs/testing.md) — snapshot update and verification workflow.

-----

<a id="model-experience"></a>
## Model Experience

None, as `@game-agent/session-snapshot` captures and compares session outputs outside the prompt-construction pipeline.

#### KV Cache effect

Snapshot tests run against recorded streams via `llm-replay` and exert no runtime effect on live provider KV caches.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Deterministic redaction relies on `redactSessionSnapshotIds` matching known dynamic ID patterns produced by the runtime.

### Dev Note

<a id="dev-note"></a>

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
