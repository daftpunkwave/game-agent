# Subsystem Reference

English | [中文](README.zh.md)

Architecture and implementation reference pages for the 12 core subsystems of **game-agent**. Each page summarizes responsibilities, public contracts, invariants, and failure handling, and links to the individual packages under [`packages/README.md`](../../packages/README.md). The Session page links to the [run-event JSON reference](run-events.md).

## Subsystems

| Subsystem | Scope & Primary Package Groups | Focus |
|---|---|---|
| [Protocol](protocol.md) | `protocol` (`contracts`, `gateway`, `inbox`, `intent-ledger`) | Single ingress/egress gateways, visibility cropping, untrusted text tagging, quotas, intent lifecycle |
| [Behavior Tree](behavior-tree.md) | `behavior` (`behavior-tree`) | `game-agent.tree/v1` schema, `TreeRunner`, `ConditionRegistry`, daily `schedule` windows, path edits |
| [Decision](decision.md) | `core/decision` | Bounded single-shot model decisions, `BASE_RULES`, tool whitelist filtering, prompt caching |
| [Transport](transport.md) | `transport` (`transport-mcp`, `transport-simulated`) | `TransportAdapter` port implementations for streamable-HTTP MCP and deterministic simulation |
| [Fleet](fleet.md) | `fleet` | Multi-agent profiles, immutable tree templates, FNV-1a staged rollouts, takeover leases, atomic persistence |
| [Telemetry](telemetry.md) | `telemetry` (`trace`, `otel`), `session/session-telemetry*` | Structured `TraceRecord` sinks, filtering, and isolated OTLP export channels |
| [Kernel](kernel.md) | `kernel` (`kernel`, `kit`, `schema`, `group`, `loader`, `include`, `hmr`, `timer`, `logger-console`) | Reactive `Context`, plugin fibers, `effect` cleanup, Typed events, YAML/schema loading |
| [Core](core.md) | `core` (`agent-runtime`, `agent`, `agent-loop`, `scope`, `system-prompt`, `tools`, `tool-executor-*`, `session`) | Shared agent loop, NPC sessions and proposal turns, tool execution, system prompt assembly, scope isolation |
| [Session](session.md) | `session`, `session-query`, `compaction`, `context`, `preset`, `skill`, `goal`, `schedule`, `todo`, `interaction`, `feedback`, `attachment` | Event-sourced sessions, versioned JSONL/SQLite formats, projections, queries, compaction, skills, goals |
| [LLM](llm.md) | `llm`, `credentials`, `guard` | `ModelAdapter`, OpenAI-compatible and Anthropic Messages clients, auth, retry, token metering |
| [Execution and Sandbox](execution-and-sandbox.md) | `fs`, `shell`, `subprocess`, `sandbox`, `terminal`, `ptc-runtime`, `spill`, `workspace`, `native`, `jobs`, `subagent`, `mcp`, `workflow`, `web`, `deliverables`, `util` | Local and OS-sandboxed file/shell execution, PTC runtime, spill storage, background jobs, subagents, MCP/web/workflow/deliverables tools |
| [API and SDK](api-and-sdk.md) | `api`, `sdk`, `typert`, `host`, `client`, `boot`, `bundle`, `settings`, `storage`, `identity`, `experimental`, `test-support` | Controllers, Typert RPC remotes, JSON-RPC server, web host, browser/terminal clients, profile boot, bundles, opt-in host plugins |
