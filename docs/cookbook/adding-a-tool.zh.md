# 新增工具

[English](adding-a-tool.md) | 中文

根据工具面向的是 kernel（插件内核）agent loop（智能体循环）还是外部游戏服务器，新增工具有两条路径：通过 `@game-agent/tools` 注册模型可用工具，或通过 `TransportAdapter` 暴露游戏内动作定义 `ActionSpec`。

## 1. kernel agent 工具（`defineTool` 与 `ctx.tools.register`）

为 kernel 运行时插件编写模型工具（`packages/core/tools`）时，在插件中声明 `inject = ['tools']`，使用 `defineTool` 构造工具定义，并在 `apply(ctx)` 内调用 `ctx.tools.register`：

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

`ToolsService` 强制检查以下注册规则：

- 每个工具都必须声明 `output: { schema, render, presentationMeta? }`，`output.schema` 会在注册时经 `assertSupportedJsonSchema` 校验。
- `run_code`（`RUN_CODE_NAME`）为 PTC（程序化工具调用）模式的保留名称，严禁注册或覆盖同名工具。
- 只有当 `execute` 协作式监听 `exec.signal` 且在中止时能够达到完全停稳（quiescence）时，才可声明正有限值 `timeoutMs`。
- 若希望参与并行批处理执行，可实现纯函数 `isConcurrencySafe(args)`；若需自定义 UI 渲染，可实现纯函数 `presentCall(args)` 与 `presentResult(args, result)`。
- 在 agent 作用域内可使用 `ctx.tools.restrict({ allow, deny })` 与 `ctx.tools.guard(fn)` 进一步单调收紧可见性或拦截执行。

## 2. 游戏动作工具（`ActionSpec`）

面向行为树 `action` 节点与有界 `decision` 节点新增游戏动作时：

1. 在 `TransportAdapter.listActions()` 中返回对应的 `ActionSpec`，对不可逆或消耗资源的动作务必设置 `consumesResources: true`，按需附带监控标签 `tags`。
2. 在 [`VisibilityPolicy`](../../packages/protocol/gateway/README.zh.md) 中为该动作产生的新状态字段或结算事件配置白名单，确保 agent 能看到完整反馈。
3. 在行为树的 `decision` 节点 `tools` 白名单中添加该动作名，或直接在 `action` 叶子节点中引用它。
