# game-agent Documentation (`docs/`)

English | [中文](README.zh.md)

This directory is the central documentation hub for **game-agent**. Package-level API, configuration, and constraint contracts live beside source code in [`packages/README.md`](../packages/README.md); this tree owns cross-layer architecture, contributor workflows, testing rules, subsystem references, cookbooks, user guides, and bilingual i18n rules.

## Documentation map

| Document / Section | Audience | Purpose |
|---|---|---|
| [Architecture](architecture.md) | Contributors & agents | Headless game client architecture, single ingress/egress gateways, intent ledger, behavior tree, bounded decisions, kernel composition, fleet, and trace |
| [Development guide](development.md) | Contributors | Prerequisites, workspace installation, composite TypeScript projects, Typert generation, daily commands, and CI summary |
| [Testing policy](testing.md) | Contributors & agents | Vitest source resolution, process-bound and platform-scoped lanes, deterministic ports, simulation tests, and smoke checks |
| [Glossary](glossary.md) | All readers | Canonical definitions for domain and runtime terms across game-agent |
| [Kernel primer](kernel-primer.md) | Plugin authors | Services, `Context`, typed `Events`, `effect` lifecycle, `Schema`, `loader`, `include`, `!!js`, and HMR |
| [User guides](user/README.md) | Players & operators | Quickstart guides for validating trees, running simulations, connecting over MCP, managing fleets, and booting profiles |
| [Cookbooks](cookbook/README.md) | Contributors | Step-by-step guides for adding packages, game transport adapters, behavior trees, and model tools |
| [Subsystems](subsystems/README.md) | Maintainers & integrators | Deep reference pages for each domain subsystem (`protocol`, `behavior-tree`, `decision`, `transport`, `fleet`, `telemetry`, `kernel`, `core`, `session`, `llm`, `execution-and-sandbox`, `api-and-sdk`) |
| [Bilingual documentation (i18n)](i18n/README.md) | Contributors & agents | Three-file pairing contract (`*.md`, `*.zh.md`, `*.i18n.yaml`), [translation rules](i18n/translation-rules.md), [terminology](i18n/terminology.md), and [style samples](i18n/style-samples.md) |
| [Documentation standard](AGENTS.md) | Agents & maintainers | Standing documentation hierarchy, one-home-per-fact taxonomy, writing rules, and wordcount budgets |
