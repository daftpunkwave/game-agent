---
description: "The test-support package group: test rigs, mock LLM servers, a Remote traffic mock, replay plugins, and snapshot test suites for game-agent tests."
kind: "package-group"
---

# test-support/ — Testing Rigs, Mocks, and Replay

English | [中文](README.zh.md)

## Summary

The `test-support` package group provides test-only helpers, HTTP mock servers, a Typert Remote traffic mock, recorded replay plugins, smoke runners, and ACP snapshot suites used across Vitest integration tests. Callers use these packages to run deterministic agent loop, tool, and protocol tests without live model credentials or external side effects.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

All seven packages under `packages/test-support/` support automated testing and smoke verification; six are libraries and `llm-replay` mounts as a kernel plugin.

| Package | Role |
|---|---|
| [`agent-loop-testkit/`](agent-loop-testkit/README.md) | Stubs inbox, model, and working-directory fixtures for agent-loop tests. |
| [`llm-mock-server/`](llm-mock-server/README.md) | Starts deterministic OpenAI-compatible HTTP mock LLM servers and error simulations. |
| [`llm-replay/`](llm-replay/README.md) | Kernel plugin that intercepts `llm/stream` calls using recorded JSONL transcripts. |
| [`loader-smoke/`](loader-smoke/README.md) | Launches example configs and runs single-turn fixture checks for smoke suites. |
| [`remote-mock/`](remote-mock/README.md) | Stands in for a host in client tests with endpoint-named unary answers, stream scripts, and a call log. |
| [`session-snapshot/`](session-snapshot/README.md) | Defines ACP snapshot suites with normalized session logs and workspace capture. |
| [`tool-testkit/`](tool-testkit/README.md) | Executes model tools and fixtures inside test containers with bounded assertions. |

<a id="related-documentation"></a>
## Related documentation

- [Testing Guide](../../docs/testing.md) — covers test tiers, fixtures, and repository verification gates.
- [Core Package Group](../core/README.md) — documents `agent-loop` and `tools` tested by these test rigs.

<a id="dev-note"></a>
## Dev Note

None.
