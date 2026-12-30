---
description: "Protocol-free simulated game for several accounts: resources, timed upgrades and training, shields, chat, raids, an accelerated game clock, cursor-addressed events, and account data stores."
kind: "package-library"
---

# @game-agent/simulated-game

English | [中文](README.zh.md)

## Summary

`@game-agent/simulated-game` is a small generic game for several accounts with no protocol code. `GameWorld` executes commands, settles timed work, raises raids and scripted chat, and records each account's events behind a cursor. `GameClock` runs game time faster than, slower than, or paused relative to an injected clock, and the account data stores keep per-account entries with revisions. Choose it to test agents against accounts, delayed settlement, and accelerated time; `@game-agent/simulated-game-server` serves it over MCP.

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

Create a `GameClock` over a `Clock`, then a `GameWorld` with rules, accounts, and an `Rng`; call `execute`, `snapshot`, `readEvents`, and `commandStatus` per account.

### When to choose it

Use it when a test or a server needs a multi-account game whose commands settle later, whose events can be re-read by cursor, and whose time can be accelerated. Use `@game-agent/transport-simulated` instead for a single in-process `TransportAdapter` without accounts or a server. `DEFAULT_GAME_RULES` and `DEFAULT_ACCOUNTS` are plain data and can be replaced as a whole.

### Entry point

Receipts follow the transport convention; a rejected command changes nothing and names what is missing. An unknown account throws `GameAgentError` with code `'SIM_UNKNOWN_ACCOUNT'`.

```ts
import { DEFAULT_ACCOUNTS, DEFAULT_GAME_RULES, GameClock, GameWorld } from '@game-agent/simulated-game'
import { ManualClock, SeededRng } from '@game-agent/ports'

const base = new ManualClock(0)
const world = new GameWorld({ clock: new GameClock(base, { rate: 60 }), rng: new SeededRng(1), rules: DEFAULT_GAME_RULES, accounts: DEFAULT_ACCOUNTS })
world.actions().find(action => action.name === 'upgrade')?.semantics
// { completion: 'deferred', completionEvents: ['building.upgraded'] }
world.execute('account-1', 'upgrade', { building: 'farm' }) // { receipt: 'accepted', correlationId, expectedSettleAt }
base.advance(10_000)
world.readEvents('account-1', null, 100).events // [building.upgraded with the same correlationId]
```

The action catalog in [`src/rules.ts`](src/rules.ts) describes expected behavior. For `upgrade`, the event name tells the agent what to expect. The matching `correlationId` identifies which command settled. The game also declares the `training` exclusive group for `train` and derives the costs of the immediate `raise_shield` action from nonzero entries in `rules.shieldCost`.

See [`src/world.ts`](src/world.ts) and [`src/account-data.ts`](src/account-data.ts) for world and account data contracts.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The world keeps one mutable state per account plus one min-heap of future happenings (settlements, raids, scripted chat) keyed by game time.

### Design notes

- **Lazy and eager driving agree**: every read and command first processes what is due, and `nextDueAt()` lets a server arm one timer for the next happening, so both styles evolve identically.
- **Two time axes**: rules use game time; `expectedSettleAt` and `occurredAt` are converted to the base clock agents share, and game times are reported as `gameTime`.
- **Visibility**: snapshots hold what a player sees (`clock`, `city`, `costs`, `army`, `alliance`, `threats`); raid strength appears only as `small`, `medium`, or `large`. `snapshot(id, true)` adds an `intel` view with exact values for tests of optional cropping.
- **Untrusted text**: chat between accounts and from scripted speakers reaches recipients only in `playerText`, never in event fields.
- **Public chat identity**. The bundled accounts have distinct `AccountProfile.speakerRef` values. Use `player:` followed by 1–64 lowercase letters, digits, underscores, or hyphens. Assign a unique public value independent of private account IDs and credentials. Keep it across renames and directory reloads. Chat from profiles without this field and all scripted lines omit the reference. Display names and message contents never supply identity.
- **Determinism**: randomness comes only from the injected `Rng`, and names sort with `compareCodeUnits`, so equal seeds and command sequences replay equally.
- **Account data**: `MemoryAccountDataStore` and `FileAccountDataStore` share one contract: names match `[a-z0-9_.-]`, values are bounded JSON, revisions grow on each write, and `expectedRevision` makes writes compare-and-set (0 means "must not exist").

### Source map

| File | Role |
|---|---|
| [`src/world.ts`](src/world.ts) | `GameWorld`: commands, idempotent receipts, events, statuses |
| [`src/commands.ts`](src/commands.ts) | Gather, upgrade, train, shield, and chat commands |
| [`src/happenings.ts`](src/happenings.ts) | Settlements, raids, and scripted chat |
| [`src/state.ts`](src/state.ts) | Account state and player-visible views |
| [`src/rules.ts`](src/rules.ts) | `GameRules`, defaults, and the action catalog |
| [`src/accounts.ts`](src/accounts.ts) | Account directory and its validation |
| [`src/clock.ts`](src/clock.ts) | `GameClock` |
| [`src/event-log.ts`](src/event-log.ts) | Cursor-addressed event log with retention |
| [`src/scheduled.ts`](src/scheduled.ts) | Min-heap of happenings |
| [`src/account-data.ts`](src/account-data.ts) | `AccountDataStore` port and memory store |
| [`src/account-data-file.ts`](src/account-data-file.ts) | File store, one atomically replaced document per account |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [`@game-agent/simulated-game-server`](../simulated-game-server/README.md) — serves this game to agents over MCP.
- [`@game-agent/mcp-game-server`](../mcp-game-server/README.md) — the `GameService` port the server adapts this game to.
- [`@game-agent/ports`](../../util/ports/README.md) — `Clock`, `ManualClock`, and `SeededRng`.
- [`@game-agent/transport-simulated`](../transport-simulated/README.md) — the single-agent in-process test double.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through `@game-agent/transport-mcp`, `@game-agent/gateway`, and `@game-agent/decision`: the action catalog and snapshot views become `ActionSpec` values and observations that visibility policies crop before decision nodes see them.

#### KV Cache effect

None directly; the action catalog is fixed for a given `GameRules`, so decision prompts that offer these actions keep a stable tool section.

<a id="known-limitations-and-deferred-work"></a>
## Known Limitations and Deferred Work

- World state lives in memory and resets when the process restarts; only account data can be kept in files.
- Content is deliberately generic (three resources, five buildings, one troop type, raids, chat) and models no real game.
- `FileAccountDataStore` serializes writes within one process; several processes sharing a directory are not coordinated.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
