# Run-event JSON reference

English | [中文](run-events.zh.md)

`game-agent --profile headless --json` and `game-agent attach --json` write one JSON object per line. Both use the shared run-event projection; each command adds its own lifecycle events.

## Compatibility

Events do not carry a vocabulary version marker. Compatibility relies on additive changes: existing event types and fields keep their meanings, new types and optional fields may be added, and consumers should ignore unknown types and fields.

## Event catalog

| Event | Stream | Fields and meaning |
|---|---|---|
| `session` | Both | `sessionId` identifies the session; `cwd` is its working directory. Attach omits `cwd` when the Host does not provide it. |
| `final` | Headless | `sessionId`, `reason` (the terminal turn reason or `null`), and lossless `text`. This event is not subject to the run-event byte bound. |
| `status:turn_start` | Both | `turn` is the numeric turn number. |
| `status:step_start` | Both | `turn` and `step` are numeric positions. |
| `status:step_end` | Both | `turn`, `step`, and optional `usage`; usage has `inputTokens`, `outputTokens`, and optional `totalTokens`, `cacheReadTokens`, `cacheWriteTokens`, and `reasoningTokens`. |
| `status:turn_end` | Both | `turn` is numeric; `reason` is an object whose `kind` identifies the ending, such as `completed`, `error`, `blocked`, or `aborted`. |
| `thinking` | Both | `text` is committed assistant reasoning. |
| `text` | Both | `text` is committed assistant text. |
| `tool_call` | Both | `callId`, `tool`, and `input` describe the call. Valid argument JSON is parsed; invalid JSON remains a string. |
| `tool_result` | Both | `callId`, `status` (`completed` or `error`), `result` text, and optional structured `error`. |
| `approval` audit | Both | `state: "asked"` carries `id`, `tool`, optional `callId`, and optional `reason`; `state: "decided"` carries the same `id` and `outcome` (`allowed-once`, `rejected`, `cancelled`, or `unavailable`). |
| `approval` interaction | Answering attach | `requestId` when supplied by the Host, terminal `ref`, `tool`, optional `callId` and `reason`, and `state` (`pending`, `answered`, `withdrawn`, or `interrupted`); `answered` may carry `outcome` (`allowed-once` or `rejected`). |
| `status:attached` / `status:reconnected` | Attach | `cursor` is the event sequence covered by the opening snapshot. |
| `status:reconnecting` | Attach | Indicates that the follow connection was lost and is being reopened. |
| `status:gap` | Attach | `afterSeq` and `beforeSeq` bound events that could not be recovered after reconnecting. |
| `user` | Attach | `text` is a user message observed in the followed session. |
| `question` | Answering attach | Optional `requestId`, terminal `ref`, `questions`, and `state` (`pending`, `answered`, `withdrawn`, or `interrupted`). Each question has `id`, `question`, `options`, and `multiSelect`. |
| `error` | Both | `message` describes a run or attach error. |

An answering attach client joins an approval request with its audit pair by `requestId` and emits one interaction sequence instead of duplicate audit and pending lines. With older Hosts that omit request IDs on forwarded approvals, attach falls back to the tool-call identity when it is available. An observer (`--no-answer`) receives the audit `asked` and `decided` events.

## Bounded lines

Shared run events and attach JSON events cap each string and object key at 8 KiB and each serialized line, including its newline, at 32 KiB. A changed payload includes `truncated: true`; if a line still exceeds its limit, structured fields are dropped before scalar fields. The `final` event is lossless and unbounded.

## Related guides

- [Attaching to a running host](../user/README.md) — choosing sessions, answering requests, and attach exit codes.
- [`@game-agent/session-run-events`](../../packages/session/session-run-events/README.md) — the shared projection package.
- [`@game-agent/headless`](../../packages/bundle/headless/README.md) — the one-shot headless JSON stream.
