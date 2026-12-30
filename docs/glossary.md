# Glossary

English | [中文](glossary.zh.md)

This glossary defines canonical domain and runtime terms used across **game-agent** documentation. Link entries by standard heading or `<a id>` anchors; implementation details live in package READMEs and subsystem pages.

## Game client and protocol

- **headless game client** — an agent runtime connected directly to a game's command and event interface without rendering frames or automating a graphical UI. <a id="headless-game-client"></a>
- **`TransportAdapter`** — the sole game-connection port in `@game-agent/contracts`; declares capabilities (`honorsIdempotencyKey`, `deliversEvents`, `canPauseGameTime`) and translates game-specific protocols (such as MCP or simulated games) into normalized receipts, snapshots, and events. <a id="transport-adapter"></a>
- **`IngressGateway`** — the single inbound boundary (`@game-agent/gateway`) that processes every raw event and snapshot in fixed order: settle intents, crop visibility, tag player-authored text, and store into `EventInbox`. <a id="ingress-gateway"></a>
- **`EgressGateway`** — the single outbound boundary (`@game-agent/gateway`) that validates proposed commands against schemas, enforces daily quotas, records intents in `IntentLedger`, delays by injected jitter, and dispatches through `TransportAdapter`. <a id="egress-gateway"></a>
- **`IntentLedger`** — the command lifecycle tracker (`@game-agent/intent-ledger`) advancing intents through `recorded`, `sent`, `accepted`, `overdue`, `in-doubt`, `rejected`, `succeeded`, `failed`, or `unknown`. <a id="intent-ledger"></a>
- **in-doubt** — the intent state recorded when `TransportAdapter.sendCommand` throws mid-flight; because the server may have executed the command, the runtime never marks it failed and never retries automatically. <a id="in-doubt"></a>
- **`EventInbox`** — the cursor-addressed bounded event queue (`@game-agent/inbox`) that deduplicates inbound events by id and counts overflows. <a id="event-inbox"></a>
- **visibility cropping** — the immutable three-stage filter (`cropFields` in `@game-agent/gateway`) that applies field whitelists, value coarsening (`bucket`, `bands`, `significant`), and size budgets in that exact order so an agent sees only player-visible data. <a id="visibility-cropping"></a>
- **`UntrustedText`** — tagged wrapper applied to player-authored game text carrying heuristic flags (`claims-authority`, `requests-assets`) for rule gating; never treated as trusted instructions. <a id="untrusted-text"></a>

## Cognition and fleet

- **behavior tree** — versioned `game-agent.tree/v1` JSON (`@game-agent/behavior-tree`) executing composites (`sequence`, `selector`, `parallel`), task scheduling (`priority`, `task`), decorators (`inverter`, `cooldown`, `schedule`), and leaves (`condition`, `action`, `decision`, `wait-event`, `set`) synchronously per tick while polling async handles. <a id="behavior-tree"></a>
- **blackboard** — the agent's cropped state view mirrored as `<view>.<field>` keys, read identically by behavior tree rules and bounded AI `decision` nodes. <a id="blackboard"></a>
- **`DecisionEngine`** — the bounded AI coordinator (`@game-agent/decision`) invoked once per `decision` node wake-up with a prefix-stable system prompt, sorted tool subset, cropped observation, recent inbox events, and isolated untrusted player text. <a id="decision-engine"></a>
- **fleet** — an operator-managed JSON collection (`@game-agent/fleet`) of agent profiles, immutable tree templates, pinned or hash-bucketed `staged` rollouts, takeover leases, spending limits, and an append-only audit log. <a id="fleet"></a>
- **takeover lease** — temporary suspension of autonomous control recorded on a fleet profile when a human operator takes over an account directly. <a id="takeover-lease"></a>

## Kernel and capability seams

- **kernel** — the in-repo plugin microkernel (`@game-agent/kernel` group) providing `Context`, `Service`, scoped `Fiber` lifecycles, typed `Events`, `effect()` cleanup, and configuration loading (`kernel-loader`, `kernel-include`, `kernel-group`, `hmr`). <a id="kernel"></a>
- **capability seam** — a swappable capability split into three roles: a **Service Definition** (kernel `Service` class registering `ctx.<key>` and types), one or more **Service Providers**, and **Consumers** injecting the service. <a id="capability-seam"></a>
- **Typert** — the in-repo reflection, schema registry, and `@Remote` RPC binding generator (`@game-agent/typert-*`) compiled during `pnpm generate:typert`. <a id="typert"></a>
- **profile** — a named launcher directory under `$GAME_AGENT_HOME/profiles/<name>` combining ordered `bundle` patch layers (`gameAgent.profile.bundles`) with user `game-agent.patch.yml` overrides. <a id="profile"></a>
- **bundle** — a package declaring `gameAgent.bundle.patch` (`@game-agent/base`, `@game-agent/headless`) that inserts or overrides plugin entries in a profile composition. <a id="bundle"></a>
