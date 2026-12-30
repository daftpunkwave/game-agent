# Architecture

English | [中文](architecture.zh.md)

This document describes the contracts between game-agent's layers as implemented in this repository. Package-level details live in each package's README and source headers; the package index is [packages/README.md](../packages/README.md).

## 1. The agent is a headless game client

An agent holds a game connection the way a player's client does: it sends commands, receives server-initiated events, and reads the screens a player could open. It does not render anything. Everything an agent knows about the world arrives through one inbound gateway, and everything it does leaves through one outbound gateway.

```text
TransportAdapter ──raw events──▶ IngressGateway ──AgentEvent──▶ EventInbox ──▶ TreeRunner / DecisionEngine
TransportAdapter ◀──GameIntent── EgressGateway ◀──ProposedCommand── TreeRunner (action) / DecisionEngine (proposal)
```

## 2. Transport adapters

`TransportAdapter` (in `@game-agent/contracts`) is the only port to a game. It declares capabilities instead of hiding them:

| Capability | Meaning | Runtime consequence |
|---|---|---|
| `honorsIdempotencyKey` | The server deduplicates commands by key | The MCP adapter sends the key; commands are not retried automatically |
| `deliversEvents` | Server-initiated events reach the adapter | Without it, the agent learns only from snapshots and command queries |
| `canPauseGameTime` | The game clock can stop while the agent decides | Local mods only; online games must rely on rules for time-critical reactions |

Implemented adapters:

- `transport-mcp` maps MCP tools to actions. Receipts follow a structured-content convention (`receipt: accepted | rejected | completed`, `correlationId`, `expectedSettleAt`). Events are optional and pulled through a configured events tool with a cursor; status queries go through a configured status tool. MCP server notifications are not relied on for event delivery, because they carry no payload and are not redelivered after a broken stream.
- `transport-simulated` is a small in-process game used for tests and accelerated simulation. It includes a hidden `intel` view that visibility policies must remove.

### Serving a game over MCP

`mcp-game-server` is the server side of the same convention. A game implements the protocol-free `GameService` port (actions, commands with an optional idempotency key, snapshots, events after a cursor, command status); the binding serves it to one authenticated account per HTTP request. Every listed tool except the reserved `get_state`, `poll_events`, and `command_status` is an action. Each request builds a fresh, stateless MCP server instance, so a client that reconnects needs no server-side session and resumes by sending its last event cursor. The MCP transport adapter sends `GameIntent.idempotencyKey` in `_meta["game-agent/idempotencyKey"]` and declares server support only when configured for a game that deduplicates it.

`simulated-game-server` (`game-agent sim-server`) serves the protocol-free `simulated-game` this way on a loopback port, so `game-agent run --config examples/simulated-game-server/agent.json` plays it without code changes:

| Surface | Path | Credential |
|---|---|---|
| MCP for one account | `POST /accounts/{accountId}/mcp` | service |
| Account directory | `GET /service/accounts` | service |
| Account data (memories, persona, skills) | `GET /service/accounts/{id}/data`, `GET\|PUT\|DELETE /service/accounts/{id}/data/{namespace}/{key}` | service |
| Clock (rate, pause, step) | `GET\|POST /control/clock` | control (optional) |

- **Accounts.** The server owns the account directory; the agent holds only the service credential, sent as an `Authorization: Bearer` header from an environment-backed `game.headers` entry or as `?key=` for clients that cannot set headers. Receipts, events, snapshots, and statuses name the account, and correlation ids of one account read as `unknown` from another.
- **Time.** Game time runs at a configurable rate over the server's clock, can pause, and can step. Receipts and events report times on the shared clock (game times stay in `gameTime` fields), so agents that do not know the game runs faster still compute correct deadlines.
- **Visibility.** Snapshots hold only what a player sees; raid strength is a coarse size. `--hidden-view` adds an explicitly labelled `intel` view for testing optional cropping. Chat text appears only in `playerText`, never in event fields.
- **Account data.** Entries carry revisions; `expectedRevision` makes writes compare-and-set (0 means "must not exist"). Data lives in memory or, with `--data-dir`, in one atomically replaced file per account.

## 3. Ingress: settle, crop, tag, store

`IngressGateway.accept` runs four stages in a fixed order:

1. **Settle.** `IntentLedger.settleFromEvent` matches the raw event to an accepted intent by server-issued correlation id only. Unmatched events are external facts, including results of actions a human operator took during a takeover.
2. **Crop.** `cropFields` applies the visibility policy: whitelist fields, coarsen values (`bucket`, `bands`, `significant`), then apply size budgets. Unlisted views and event types are removed entirely. The order is fixed so that cost limits can never remove a field before correctness decides whether it is visible.
3. **Tag.** Player-authored text becomes `UntrustedText` with heuristic flags such as `claims-authority` and `requests-assets`. Flags are inputs for rule nodes (for example, gating resource transfers); they are not a security boundary.
4. **Store.** The event enters the agent's `EventInbox` with a monotonic cursor; duplicates by event id are dropped and overflow is counted.

`IngressGateway.observe` crops snapshots the same way. The runtime mirrors cropped fields into the blackboard as `<view>.<field>`, so rule nodes and the model see the same player-visible world.

The [world projection](../packages/core/agent-runtime/README.md) merges visible patches, reapplies field limits and removes expired or invalidated facts. A game may opt into bounded historical evidence. Reports, social ties and earlier observations remain separate from current facts. An assigned goal advances only on a matching game confirmation.

## 4. Egress: validate, quota, record, jitter, send

`EgressGateway.dispatch` refuses unknown actions, invalid arguments, and exhausted daily quotas before anything reaches the game. Accepted commands are recorded in the ledger, delayed by a jitter drawn from the injected random source, sent, and updated with the receipt. If sending throws, the intent becomes `in-doubt`: the game may or may not have executed it, so it is never marked failed and never retried automatically.

Games may declare [action semantics](../packages/protocol/contracts/README.md) in their catalogs. The gateway checks visible preconditions and exclusive groups before charging quota and again before sending. Costs, effects, expected duration and completion hints inform planning. Only the game can confirm execution.

## 5. Intent ledger

```text
recorded ─▶ sent ─▶ accepted ─▶ succeeded | failed
   │          │        └─▶ overdue ─▶ (query) accepted | succeeded | failed | unknown | in-doubt
   │          ├─▶ succeeded (completed receipt) | rejected
   │          └─▶ in-doubt ─▶ succeeded | failed | unknown
   └─▶ rejected (cancelled before send)
```

Deadlines come from the game's expected settle time plus a grace of `max(graceMs, graceRatio × expected duration)`. Overdue intents are reconciled through `TransportAdapter.queryCommand` when the game offers it.

An unknown query result for a resource-consuming action leaves the command in doubt. A late correlated event can still settle it. The [recovery cycle](subsystems/core.md) protects matching unresolved commands across restarts. The game remains responsible for authoritative accounting and idempotency.

## 6. Behavior tree on the agent side

- **Format.** `game-agent.tree/v1` JSON with an id and an integer version. Node paths (`root/0/2`) address nodes for editing, tracing, and runtime state.
- **Validation.** `validateTreeDefinition` reports every problem with its path and can check condition and action names against catalogs.
- **Editing.** `replaceNode`, `insertChild`, and `removeNode` return a new definition with the version incremented. Editors (CLI today, web and desktop later) share these operations.
- **Execution.** `TreeRunner.tick` polls asynchronous handles through `TreeHost`. Both `action` and `decision` wait for accepted commands to settle. A decision succeeds when the batch has finished waiting and at least one action has a confirmed success. A deadline without a query port ends the wait and leaves the intent open for late settlement. `wakeAt` reports the next cooldown, schedule boundary, or wait timeout.
- **Task scheduling.** A [`priority` node](subsystems/behavior-tree.md) checks admission on each tick and runs up to `maxConcurrent` tasks. Games supply the predicates and priorities. Suspended branches keep their position, waits, and sent commands. Model turns share one NPC session and run in order.
- **Replacement.** `AgentRuntime.replaceTree` cancels pending decisions and unsent commands and resets node state and cooldowns. The ledger continues to track commands already sent.

## 7. Bounded decisions (AI nodes)

`run`, `simulate`, and direct `AgentRuntime` callers use the same `AgentLoop`. Each NPC has its own `Agent` and `Session`. `AgentRuntime` manages the game connection, gateways, and behavior tree. Rules run without model calls. Each configured `decision` node starts one turn on the NPC's agent and calls the model once.

`DecisionEngine` prepares the game rules, node goal, optional persona, cropped observation, recent events, and sorted tools allowed by the node. Player messages occupy a separate untrusted data section. The [proposal adapter](../packages/core/agent-loop/README.md) sends this decision's input to `ModelAdapter`, keeping earlier turns and general host tools out of the request. `model-openai-compatible` connects to OpenAI-compatible Chat Completions endpoints. Simulations use `ScriptedModelAdapter`.

The proposal executor records tool calls and ends the turn. `DecisionEngine` rejects unlisted tools, invalid arguments, and calls beyond `maxProposals`. `AgentRuntime` sends validated proposals through `EgressGateway` and tracks token usage per NPC, including cached input.

The next decision sees [recent action evidence](subsystems/decision.md). Receipts and status queries use the per-action `visibility.actionResults` allowlist. A settlement event uses its event policy. A proposal receipt in the session acknowledges the call only. New evidence updates the NPC's history without starting a model turn.

## 8. Composition and scheduling

The kernel is the in-repo `@game-agent/kernel` package (with `schema`, `loader`, `include`, `group`, `timer`, `logger-console`, and `hmr` in the same group). `GameAgentHost` is a kernel service registered as `ctx.gameAgents`; it starts agent runtimes and gives each an `AgentScheduler` that:

- steps immediately when the runtime reports new events or finished work,
- otherwise steps at the tree's `wakeAt` or at a heartbeat, whichever comes first,
- never runs two steps of the same agent at once,
- backs off exponentially after failures and reports them as `fault` traces, so one faulty agent does not stall the others in its process.

Unloading the plugin stops every agent it started. Each host grant applies to one runtime instance. A replacement revokes dispatch before waiting for the old scheduler to drain.

## 9. Fleet operations

`@game-agent/fleet` keeps a plain JSON document of agent profiles and published tree templates:

- **Profiles** carry realm, account reference, pinned tree version, persona (risk appetite, language, daily message budget, goal weights), active-hour windows, and spending limits for premium currency.
- **Lifecycle** commands: batch create, pause, resume, release (the account returns to ordinary player control), and takeover leases for human operators.
- **Templates** are immutable once published. Rollout is `pinned` by default; `staged` moves a stable, hash-selected percentage of agents to a newer version, so one bad edit never reaches every agent at once.
- **Audit.** Every mutating command records operator, action, affected agents, and details.

The [managed CLI](../apps/cli/README.md) applies local revisions and reports the last acknowledged state through `fleet status`. Check the acknowledgement before handing control to an operator. Local ownership assumes a shared trusted directory and one PID namespace.

## 10. Observability

Use the [trace commands](../apps/cli/README.md) to replay one NPC, compare two timelines or report token use, declared resource costs and confirmed outcomes. The report keeps missing evidence separate. Raw trace files can contain private data and need restricted access.

Every gateway stage, node outcome, decision, reconciliation, and fault produces a `TraceRecord` with an agent id, a category (`tick`, `intent`, `settlement`, `ingress`, `decision`, `operator`, `fault`), game-defined tags (for example `resource-gain`, `combat`, `spending`), and structured details. Sinks keep records in memory or append them to JSON Lines files; `filterTrace` selects by agent, category, tag, and time.
