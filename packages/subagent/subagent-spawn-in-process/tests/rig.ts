import { mountWorkingDirectoryFixture } from '../../subagent/tests/working-directory-fixture.ts'
import { join } from 'node:path'
import * as JsonlSessionPersistence from '@game-agent/session-persistence-jsonl'
import { Context } from '@game-agent/kernel'
import type { Agent } from '@game-agent/agent'
import AgentLoop from '@game-agent/agent-loop'
import { mountAgentLoopTestDependencies } from '@game-agent/agent-loop-testkit'
import { LocalBashExecutor } from '@game-agent/bash-local'
import * as BashEnvPlugin from '@game-agent/shell-env'
import LocalSubprocessRuntime from '@game-agent/subprocess-local'
import * as ToolBash from '@game-agent/tool-bash'
import * as LlmMessages from '@game-agent/llm-messages-api-key'
import SubagentRuntime from '@game-agent/subagent'
import * as Spawn from '../src/index.ts'
import MessagesAuth from '@game-agent/messages-auth'
import * as ToolSubagent from '@game-agent/tool-subagent'

/**
 * Shared runtime for the spawn-backend e2e: the full real stack (Messages API
 * adapter + real bash tool + the subagent tool bound to the spawn backend), so
 * a real parent agent can delegate to a real in-process child that does real
 * work (writes a file). Lives outside the *.e2e.ts pattern so importing it never
 * re-registers another file's tests.
 */
export async function spawnRig(workdir: string): Promise<Context> {
  const ctx = new Context()
  // This runtime installs only the global default persona, so both parent and
  // spawned children render it. It stays neutral for both roles; the
  // delegation nudge lives in the e2e's user prompt and the subagent tool's
  // own description.
  await mountAgentLoopTestDependencies(ctx, {
    workingDirectory: true,
    systemPrompt: { personaPrefix: 'You are a coding agent. Report only when the requested work is done.' },
  })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(MessagesAuth)
  await ctx.plugin(LlmMessages)
  await ctx.plugin(LocalSubprocessRuntime)
  await ctx.plugin(BashEnvPlugin)
  await ctx.plugin(LocalBashExecutor, { cwd: workdir, timeoutMs: 30_000 })
  await ctx.plugin(ToolBash)
  await ctx.plugin(JsonlSessionPersistence, { root: join(workdir, '.sessions') })
  await mountWorkingDirectoryFixture(ctx)
  await ctx.plugin(SubagentRuntime)
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  // The model-facing subagent tool, bound to the spawn backend.
  await ctx.plugin(ToolSubagent, { provider: 'spawn' })
  return ctx
}

export async function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  do {
    await agent.whenIdle()
  } while (await ctx.subagents.waitForTreeWork(agent))
}
