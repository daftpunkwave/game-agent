# Fleet Subsystem

English | [中文](fleet.zh.md)

[`@game-agent/fleet`](../../packages/fleet/fleet/README.md) manages multi-agent populations as plain diffable `game-agent.fleet/v1` JSON documents without hardcoding game-specific operator actions or credentials.

## Data model (`model.ts`)

| Entity | Key Fields | Contract |
|---|---|---|
| `AgentProfile` | `agentId`, `displayName`, `realm` (`region`, `server`), `account`, `tree` (`templateId`, `version`), `persona` (`risk`, `language`, `messagesPerDay`, `goals`), `schedule`, `spending`, `status`, `takeover` | Lifecycle spans `active`, `paused`, `takeover`, `released`; `account` is a reference only, never storing secrets |
| `TreeTemplateRecord` | `templateId`, `version`, `definition` | Immutable once published (`publishTemplate`); validated via `validateTreeDefinition` |
| `RolloutPolicy` | `pinned` or `{ kind: 'staged', targetVersion, percent }` | `rolloutBucket(agentId)` hashes `agentId` with 32-bit FNV-1a (`0..99`) for stable staged upgrades |

## Operator operations (`fleet.ts` & `storage.ts`)

- **Atomic file storage**: `loadFleetDocument` rejects foreign formats (`INVALID_FLEET_FILE`) and `saveFleetDocument` writes via `@game-agent/atomic-write` with `0o600` file permissions and `0o700` parent directory permissions.
- **Audit trail**: Every mutating command (`create`, `release`, `pause`, `resume`, `beginTakeover`, `endTakeover`, `adjustSpending`, `publishTemplate`, `setRollout`) appends an operator-attributed audit entry stamped by the injected `Clock`.
- **Single-process ownership**: The storage layer performs no cross-process locking; one operator process or CLI command (`game-agent fleet`) owns the document at a time.
