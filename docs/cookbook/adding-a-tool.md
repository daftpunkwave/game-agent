# Adding a Tool

English | [中文](adding-a-tool.zh.md)

Depending on whether your tool targets the kernel agent loop or an external game server, tools are registered through `@game-agent/tools` or exposed as `ActionSpec` definitions by a `TransportAdapter`.

## 1. Kernel agent tool (`defineTool` + `ctx.tools.register`)

When building a plugin for the kernel runtime (`packages/core/tools`), declare `inject = ['tools']`, construct the tool with `defineTool`, and register it inside `apply(ctx)`:

```ts
import type { Context } from '@game-agent/kernel'
import { defineTool } from '@game-agent/tools'

export const inject = ['tools']

export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'inspect_status',
    description: 'Return a summary status message.',
    parameters: {
      type: 'object',
      properties: { target: { type: 'string', description: 'Target identifier' } },
      required: ['target'],
    },
    output: {
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, exec) {
      exec.signal.throwIfAborted()
      return { ok: args.target.length > 0 }
    },
  }))
}
```

Key registration rules enforced by `ToolsService`:

- Every tool must declare `output: { schema, render, presentationMeta? }`; `output.schema` is validated at registration via `assertSupportedJsonSchema`.
- The name `run_code` (`RUN_CODE_NAME`) is reserved for programmatic tool-calling mode (`ptc`) and cannot be registered or shadowed.
- Declare `timeoutMs` (positive finite number) only if `execute` observes `exec.signal` cooperatively and reaches quiescence on abort.
- Optionally implement pure `isConcurrencySafe(args)` to opt into parallel batch execution, and pure `presentCall(args)` / `presentResult(args, result)` for UI rendering.
- Use `ctx.tools.restrict({ allow, deny })` or `ctx.tools.guard(fn)` inside an agent scope to narrow visibility or deny execution monotonically.

## 2. Game action tool (`ActionSpec`)

When exposing a new in-game command to behavior-tree `action` and bounded `decision` nodes:

1. Return an `ActionSpec` entry from `TransportAdapter.listActions()`, setting `consumesResources: true` on irreversible or currency-spending actions and attaching monitoring `tags` when helpful.
2. Whitelist any new outcome or event fields produced by that action inside your [`VisibilityPolicy`](../../packages/protocol/gateway/README.md) so the agent can observe results cleanly.
3. Add the action name to a `decision` node's `tools` whitelist (or bind it in an `action` leaf) in your behavior tree.
