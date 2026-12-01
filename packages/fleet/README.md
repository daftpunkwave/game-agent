---
description: "The fleet package group: multi-agent profile registries, versioned tree templates, staged rollouts, takeover leases, and audit storage under packages/fleet/."
kind: "package-group"
---

# fleet/ — Multi-Agent Fleet Management

English | [中文](README.zh.md)

## Summary

The `fleet` package group models and persists multi-agent deployments in plain diffable JSON documents (`game-agent.fleet/v1`). Operators use it to batch-provision agent profiles, pause or resume accounts, grant human takeover leases, enforce spending caps, publish immutable behavior tree templates, and drive staged rollouts. Game-specific operator actions and credentials stay outside this group in deployment layers and game adapters.

## Table of Contents

- [Packages](#packages)
- [Related documentation](#related-documentation)
- [Dev Note](#dev-note)

-----

<a id="packages"></a>
## Packages

This group contains a single library package providing the fleet data model, operator commands, and atomic JSON storage.

| Package | Kind | Role |
|---|---|---|
| [`fleet/`](fleet/README.md) | `package-library` | `FLEET_FORMAT` document model, `Fleet` operator command surface, `rolloutBucket` hash, and atomic file storage |

<a id="related-documentation"></a>
## Related documentation

- [Fleet Subsystem](../../docs/subsystems/fleet.md) — data model invariants, FNV-1a staged rollout, and operator audit trail.
- [User Guides](../../docs/user/README.md) — CLI `game-agent fleet` subcommands and operational flags.
- [Architecture](../../docs/architecture.md) — how fleet profiles and takeover leases interact with live agent runtimes.

<a id="dev-note"></a>
## Dev Note

None.
