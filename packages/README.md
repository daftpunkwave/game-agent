---
description: "Index and layer dependency rules for all 50 workspace package groups under packages/."
kind: "package-group"
---

# packages/ — Workspace Package Groups

English | [中文](README.zh.md)

## Summary

All 270 `@game-agent/*` workspace packages live under `packages/<group>/<name>` across 50 functional groups. Game protocol and runtime core groups follow strict unidirectional dependency rules enforced by `pnpm check:boundaries`, while capability plugin groups are governed by declared `exports`, acyclic dependencies, and source-usage checks. Open a group page below to inspect direct packages, service keys, and boundaries.

## Table of Contents

- [Layer rules](#layer-rules)
- [Package groups](#package-groups)
- [Dev Note](#dev-note)

-----

<a id="layer-rules"></a>
## Layer rules

Every cross-package import must target a declared `exports` entry in `package.json`, match `tsconfig.json` project references (`pnpm sync:projects`), and form an acyclic graph whose runtime dependencies are referenced in source files. Protocol and core runtime groups obey additional constraints:

| Group | May depend on | Layer notes |
|---|---|---|
| `kernel`, `util` | Own group (`util` may use `kernel`) | Foundational runtime, injected ports, value/error helpers |
| `protocol`, `telemetry`, `behavior`, `transport` | `kernel`, `util`, `protocol` (plus `telemetry` for `protocol`) | `@modelcontextprotocol/*` confined to `transport` and the `mcp` capability group; `behavior` forbids Node I/O |
| `core` | `kernel`, `util`, `protocol`, `telemetry`, `behavior`, `core` | `decision` and `agent-runtime` forbid direct network, fs, or process I/O |
| `llm` | `kernel`, `util`, `protocol`, `core` | Confines vendor model SDKs behind `ModelAdapter` / `LlmRuntime` |
| `fleet` | `kernel`, `util`, `protocol`, `behavior` | Operator fleet state, rollouts, atomic storage |
| `boot` | `kernel`, `util`, `protocol`, `telemetry`, `behavior`, `core` | Profile booters, CLI handoff, `GameAgentHost` |

Kernel capability groups follow declared dependencies and acyclicity without additional group-matrix restrictions.

<a id="package-groups"></a>
## Package groups

Each group directory contains a bilingual map covering every package in that group:

| Group | Focus | Packages |
|---|---|---|
| [`protocol/`](protocol/README.md) | Game contracts, ingress/egress gateways, inbox, intent ledger | 4 |
| [`behavior/`](behavior/README.md) | `game-agent.tree/v1` behavior tree validation and tick runner | 1 |
| [`transport/`](transport/README.md) | Game access on both sides: `TransportAdapter` implementations (`transport-mcp`, `transport-simulated`), the MCP game server binding, and the simulated game and its server | 5 |
| [`fleet/`](fleet/README.md) | Multi-agent profiles, rollouts, takeover leases, audit | 1 |
| [`telemetry/`](telemetry/README.md) | Structured trace records and OpenTelemetry log channels | 2 |
| [`kernel/`](kernel/README.md) | Reactive `Context`, loader, YAML include, schema, HMR, timer | 9 |
| [`core/`](core/README.md) | `AgentRuntime`, `DecisionEngine`, agent loop, tools, system prompt, scope | 11 |
| [`boot/`](boot/README.md) | Profile boot, app host, cmdline handoff, config editor, HMR | 5 |
| [`bundle/`](bundle/README.md) | Declarative `base`, `headless`, `host-app`, `sdk-app`, `sdk-minimal`, and `web-app` composition bundles | 6 |
| [`llm/`](llm/README.md) | LLM runtime, Messages & OpenAI-compatible adapters, auth, retry, metering | 8 |
| [`credentials/`](credentials/README.md) | Credential storage seam, local store, and authorization | 3 |
| [`guard/`](guard/README.md) | Loop guards for repeat tool failures and timeout ceilings | 2 |
| [`session/`](session/README.md) | Format migrations, JSONL/SQLite persistence, projections, message quotes, working dir | 20 |
| [`session-query/`](session-query/README.md) | Unified session search contract, SQLite FTS5 backend, list tool | 3 |
| [`compaction/`](compaction/README.md) | Summarization, image offloading, tool result pruning, `/compact` | 5 |
| [`context/`](context/README.md) | Workspace instructions, `@file`/session refs, wall-clock context | 5 |
| [`preset/`](preset/README.md) | Agent preset schemas, registry, and persona plugins | 3 |
| [`goal/`](goal/README.md) | Autonomous multi-round goals and driver command/tools | 4 |
| [`schedule/`](schedule/README.md) | Cron and one-shot timer scheduling service and tool | 2 |
| [`todo/`](todo/README.md) | Session todo list management tool | 1 |
| [`interaction/`](interaction/README.md) | Approvals, user questions, action cards, slash commands, permissions | 6 |
| [`feedback/`](feedback/README.md) | Message feedback recording service and command | 2 |
| [`attachment/`](attachment/README.md) | Content-addressed attachment interface and local store | 2 |
| [`fs/`](fs/README.md) | Filesystem seam, local/sandbox backends, observation policy, fs/search/edit tools | 8 |
| [`shell/`](shell/README.md) | Shell seam, env registry, local/sandbox bash & pwsh executors and tools | 10 |
| [`sandbox/`](sandbox/README.md) | Process sandbox policy, OS runners, and Windows ACL runner | 4 |
| [`subprocess/`](subprocess/README.md) | Subprocess seam, local scrubbed runner, Win32 Job Object primitives | 3 |
| [`terminal/`](terminal/README.md) | Owner-scoped persistent PTY service and bash backend | 2 |
| [`ptc-runtime/`](ptc-runtime/README.md) | Programmatic tool-calling runtime seam and Node evaluator | 2 |
| [`spill/`](spill/README.md) | Spill storage seam, local store, and token retention policy | 3 |
| [`jobs/`](jobs/README.md) | Background job tracking seam, local runner, and job tools | 3 |
| [`subagent/`](subagent/README.md) | Subagent spawning/forking in-process engines and control tools | 5 |
| [`mcp/`](mcp/README.md) | MCP client bridge, shared resource tools, and settings-driven server manager | 3 |
| [`workflow/`](workflow/README.md) | Workflow engine interface, sandboxed Node.js engine, and workflow tool | 3 |
| [`web/`](web/README.md) | Web provider registry, anonymous HTTP(S) fetch, and web search/fetch tools | 3 |
| [`deliverables/`](deliverables/README.md) | File-reference guidance, the present tool, and per-turn workspace changes | 3 |
| [`experimental/`](experimental/README.md) | Opt-in Host plugins: tool authorization review, earlier-session search, the timeline planner, and webhook-started sessions | 7 |
| [`workspace/`](workspace/README.md) | Active workspace resolution and directory context service | 1 |
| [`native/`](native/README.md) | Host operating system metadata helpers | 1 |
| [`api/`](api/README.md) | Remote gateway, access control, and domain BFF controllers | 9 |
| [`sdk/`](sdk/README.md) | Stdio JSON-RPC wire protocol, out-of-process server, and TypeScript client | 3 |
| [`typert/`](typert/README.md) | Type reflection protocol, AST generator, registry, and loader | 4 |
| [`host/`](host/README.md) | HTTP/HTTPS webserver, token auth, directory picker, static SPA, inventory | 5 |
| [`client/`](client/README.md) | Host RPC connections, browser/Node client carriers, terminal attach, synced config, stores, uploads, and browser UI plugins | 39 |
| [`settings/`](settings/README.md) | Layered runtime settings domain service | 1 |
| [`storage/`](storage/README.md) | Key/domain storage seam with JSON and SQLite backends | 4 |
| [`identity/`](identity/README.md) | Anonymous installation identity helper | 1 |
| [`skill/`](skill/README.md) | Skill discovery seam, filesystem loader, and model tool | 3 |
| [`test-support/`](test-support/README.md) | Deterministic testkits, jsdom client runtime, mock/replay LLM servers, a Remote traffic mock, and loader smoke helpers | 8 |
| [`util/`](util/README.md) | Atomic writes, errors, ports, time, crypto, ripgrep, value helpers | 22 |

<a id="dev-note"></a>
## Dev Note

None.
