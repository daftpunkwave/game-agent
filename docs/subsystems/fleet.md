# Fleet Subsystem

English | [中文](fleet.zh.md)

[`@game-agent/fleet`](../../packages/fleet/fleet/README.md) manages multi-agent populations as plain diffable `game-agent.fleet/v1` JSON documents without hardcoding game-specific operator actions or credentials.

## Data model (`model.ts`)

| Entity | Key Fields | Contract |
|---|---|---|
| `AgentProfile` | `agentId`, `displayName`, `realm` (`region`, `server`), `account`, `tree` (`templateId`, `version`), `persona` (`risk`, `language`, `messagesPerDay`, `goals`), `schedule`, `spending`, `status`, `takeover` | Lifecycle spans `active`, `paused`, `takeover`, `released`; a new takeover carries a lease id and expiry; `account` is a reference only, never storing secrets |
| `TreeTemplateRecord` | `templateId`, `version`, `definition` | Immutable once published (`publishTemplate`); validated via `validateTreeDefinition` |
| `RolloutPolicy` | `pinned` or `{ kind: 'staged', targetVersion, percent }` | `rolloutBucket(agentId)` hashes `agentId` with 32-bit FNV-1a (`0..99`) for stable staged upgrades |

## Operator operations (`fleet.ts` & `storage.ts`)

- **Atomic file storage**: `loadFleetDocument` rejects foreign formats (`INVALID_FLEET_FILE`) and `saveFleetDocument` writes via `@game-agent/atomic-write` with `0o600` file permissions and `0o700` parent directory permissions. `FileTakeoverCommandStore.save` upserts command records by `intentId` while holding the lock, preserving independent host snapshots and terminal states. Its `crossHost` lock mode avoids PID-based stale-lock deletion on shared filesystems, so a crashed remote holder can require operator cleanup. `inspectLock()` and `clearLock(record)` expose exact-record maintenance without TTL inference.
- **Audit trail**: Every mutating command (`create`, `release`, `pause`, `resume`, `beginTakeover`, `endTakeover`, `adjustSpending`, `publishTemplate`, `setRollout`) appends an operator-attributed audit entry stamped by the injected `Clock`.
- The CLI holds a local writer lock across each read, edit, and save. Callers using the storage API directly must serialize their own edits.
- `FileResourceCoordinator` is a generic same-filesystem reservation store for opaque action costs. It uses a cross-host-safe file mutex, owner epochs, fencing tokens, lease renewal, commit on confirmed success, release on failure, and a durable revision for `CasResourceCoordinator.reserveAtRevision`. A crashed remote writer can leave `FILE_LOCK_TIMEOUT` until the lock is cleaned up. `HttpResourceCoordinator` exposes owner fencing and revision CAS with a server-authoritative clock. A new owner must use explicit transfer before settling a held reservation from a previous owner. The game service remains responsible for enforcing the optional dispatch fence.

## Confirm a local handoff

Configure [`game-agent run`](../../apps/cli/README.md) with the same fleet file, agent ID, and account reference. Each watcher reserves one agent and account until it exits. Batch creation copies one account reference to every profile. To run several agents simultaneously, create them with distinct account references.

The watcher checks the document every `fleet.pollMs` milliseconds (default 1,000, range 100–60,000). A successful edit may take one poll plus time to drain outstanding work.

```sh
game-agent fleet takeover --file fleet.json --agent worker --operator ops
game-agent fleet status --file fleet.json --agent worker --json
game-agent fleet handback --file fleet.json --agent worker --operator ops
```

Wait for `confirmed: true`, `applied.status: "takeover"`, and `applied.connected: false` before playing on the account. The host first revokes dispatch, drains local decisions and sends, and disconnects. The lease holder can return control with `handback`. The host reconnects and observes the game before confirming active control. A receipt describes local ownership. An accepted game action may still complete on the server.

`status` exits 0 for a matching live receipt, 1 for an unconfirmed edit, and 2 for usage or runtime errors. Compare `desired` with `applied` and inspect `reason`. The receipt must match the profile, revision, PID and both lock tokens. It expires after the greater of five seconds and three polling intervals. The watcher checks both locks before dispatch. A displaced watcher cannot overwrite a successor's receipt or remove its locks, even when the PID is reused. A failed refresh blocks new dispatch until a successful check. Traces include `fleet.applied` with the tree version and revision, or the stage that failed, such as `fleet.read.failed`.

Keep the full audit history. File coordinators require one trusted directory with atomic exclusive-create semantics, while their cross-host lock mode avoids local PID-based takeover. The deployment authenticates the operator and game account. The CLI records an operator name and compares account references. Cross-host ownership can use the HTTP coordinator or another shared implementation, and the game service must enforce dispatch fences before accepting commands.
