# Session Subsystem

English | [中文](session.zh.md)

The session subsystem turns [`@game-agent/session`](../../packages/core/session/README.md)'s append-only event log into durable storage, incremental UI/search projections, compaction, scheduled goals, interactive approvals, and turn-level context injection.

## Durability, migrations, and search

| Package Family | Key Packages | Responsibility |
|---|---|---|
| Format & migrations (`packages/session/`) | [`session-format`](../../packages/session/session-format/README.md), [`session-format-catalog`](../../packages/session/session-format-catalog/README.md), `session-format-v0-to-v1`..`v3-to-v4` | Pure streaming codecs and adjacent schema migrations between released Session format versions (`v0` → `v4`) |
| Persistence & cache (`packages/session/`) | [`session-persistence`](../../packages/session/session-persistence/README.md), `session-persistence-jsonl`, `session-persistence-sqlite`, [`session-checkpoint-policy`](../../packages/session/session-checkpoint-policy/README.md), [`session-projection`](../../packages/session/session-projection/README.md), [`session-projection-cache`](../../packages/session/session-projection-cache/README.md) | Durable JSONL/SQLite storage seams, semantic checkpoints before side effects, and throttled per-session projection checkpoints (`sessionStats`, `sessionTitle`, `turnOutline`) |
| Run events & quotes (`packages/session/`) | [`session-run-events`](../../packages/session/session-run-events/README.md), [`message-quotes`](../../packages/session/message-quotes/README.md) | Pure projection of committed Session events into bounded run events shared by headless `--json` and remote clients, plus selection quotation controls and blockquote rendering |
| Workspace & search (`packages/session/`, `packages/session-query/`) | [`working-directory`](../../packages/session/working-directory/README.md), [`session-query`](../../packages/session-query/session-query/README.md), `session-query-sqlite`, `tool-session-list` | Session-bound working directory access control and SQLite FTS5 full-text session search |

## Turn context, compaction, and interactive capabilities

| Group | Packages | Responsibility |
|---|---|---|
| [`compaction`](../../packages/compaction/README.md) | `compaction`, `compaction-basic`, `compaction-image-offload`, `compaction-tool-result-pruner`, `command-compact` | Context pressure reduction through image offloading, stale tool-result pruning, and manual/automatic summarization |
| [`context`](../../packages/context/README.md), [`skill`](../../packages/skill/README.md) | `agent-instructions`, `file-reference`, `file-reference-local`, `session-reference`, `time-context`, `skill`, `skill-filesystem`, `tool-skill` | Dynamic context injectors for workspace instructions (`AGENTS.md`), file/session references, wall-clock dates, and layered skill discovery and loading |
| [`preset`](../../packages/preset/README.md) | `agent-preset`, `agent-preset-registry`, `persona` | Named agent presets and per-agent persona configuration |
| [`goal`](../../packages/goal/README.md), [`schedule`](../../packages/schedule/README.md), [`todo`](../../packages/todo/README.md) | `goal`, `goal-round-driver`, `command-goal`, `tool-goal`, `schedule`, `tool-schedule`, `tool-todo` | Autonomous multi-round goal loops, recurring cron/one-shot timers, and task lists |
| [`interaction`](../../packages/interaction/README.md), [`feedback`](../../packages/feedback/README.md), [`attachment`](../../packages/attachment/README.md) | `user-approval`, `user-questions`, `tool-ask-user`, `permission-presets`, `action-cards`, `commands`, `message-feedback`, `command-feedback`, `attachment`, `attachment-local` | Interactive user approvals, question tools, slash commands, message feedback, and attachment uploads |
