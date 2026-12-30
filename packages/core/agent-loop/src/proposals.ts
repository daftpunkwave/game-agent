/**
 * Run proposal-only turns on the standard Agent driver. One registry can host
 * many isolated sessions, each with its own provider and scoped tool executor.
 * @module game-agent-agent-loop/proposals
 */
import AgentRegistry, { type AgentHandle } from '@game-agent/agent'
import { brandString } from '@game-agent/brand'
import { Context } from '@game-agent/kernel'
import LlmRuntime, { createUserMessage } from '@game-agent/llm'
import SessionStore, { type SessionId } from '@game-agent/session'
import SessionProjections from '@game-agent/session-projection'
import SystemPrompt from '@game-agent/system-prompt'
import ToolRuntime from '@game-agent/tools'
import { raceAbort } from './abort.ts'
import AgentLoop from './index.ts'
import { ProposalAdapter, type ProposalInput, type ProposalOutput } from './proposal-adapter.ts'
import { ProposalExecutor } from './proposal-executor.ts'

export type { ProposalInput, ProposalOutput }
export { raceAbort }

/** The session position is assigned by the driver, never by the provider. */
export interface ProposalTurn extends ProposalOutput {
  readonly turn: number
}

/** A deployment supplies the stable instructions and the underlying completion port. */
export interface ProposalModel {
  readonly name: string
  readonly system: string
  complete(request: ProposalInput, signal: AbortSignal): Promise<ProposalOutput>
}

/** Mount only the services required by the ordinary Agent factory and driver. */
async function prepareContext(parent?: Context): Promise<Context> {
  const ctx = parent ?? new Context()
  try {
    if (!ctx.get('llm')) await ctx.plugin(LlmRuntime)
    if (!ctx.get('sessions')) await ctx.plugin(SessionStore)
    if (!ctx.get('sessionProjections')) await ctx.plugin(SessionProjections)
    if (!ctx.get('systemPrompt')) await ctx.plugin(SystemPrompt, { includeRuntimeIdentity: false, includeRuntimeContext: false })
    if (!ctx.get('tools')) await ctx.plugin(ToolRuntime)
    if (!ctx.get('agents')) await ctx.plugin(AgentRegistry)
    if (!ctx.get('agentLoop')) await ctx.plugin(AgentLoop, { agents: [] })
    return ctx
  } catch (error) {
    if (parent === undefined) await ctx.fiber.dispose()
    throw error
  }
}

/** A shared Kernel for agents whose actions must be approved outside the loop. */
export class ProposalHost {
  private context: Promise<Context> | undefined

  constructor(private readonly parent?: Context) {}

  /**
   * Publish one Agent, including a session for rule-only participants.
   * @param id - session identity.
   * @param model - proposal provider and fixed instructions.
   * @param retainedTurns - optional positive limit on closed turns in a fresh memory-only session.
   * @returns the serialized proposal interface over the published Agent.
   */
  async open(id: string, model?: ProposalModel, retainedTurns?: number): Promise<ProposalSession> {
    const ctx = await (this.context ??= prepareContext(this.parent))
    // A persistence backend acquires write ownership before Agent setup runs.
    if (retainedTurns !== undefined && ctx.get('sessionPersistence') !== undefined) {
      throw new Error('a proposal turn window requires an in-memory session without persistence')
    }
    if (retainedTurns !== undefined && ctx.get('compaction') !== undefined) {
      throw new Error('a proposal turn window does not support compaction')
    }
    const executor = new ProposalExecutor()
    const provider = `proposal-${id}`
    const agents = ctx.get('agents')
    if (agents === undefined) throw new Error('Proposal turns require an active Agent registry')
    const handle = await agents.create({
      sessionId: brandString<SessionId>(id),
      agentOptions: model === undefined ? {} : { provider, model: model.name },
      setup: async (scope, agent) => {
        if (retainedTurns !== undefined) agent.session.enableTurnWindow(retainedTurns)
        scope.tools.setExecutor(executor)
        if (model !== undefined) {
          scope.systemPrompt.section({ name: 'proposal-instructions', order: 0, complete: true, interpolate: false, text: model.system })
          scope.llm.registerAdapter([provider], new ProposalAdapter((request, signal) => model.complete(request, signal)))
        }
      },
    })
    return new ProposalSession(handle, executor)
  }

  /** Only standalone hosts own a root. Mounted services belong to the caller's fiber. */
  async dispose(): Promise<void> {
    const context = this.context
    this.context = undefined
    if (this.parent !== undefined) return
    const ctx = await context
    await ctx?.fiber.dispose()
  }
}

/** Serialize concurrent callers so a step can see only its own admitted tools. */
export class ProposalSession {
  private tail = Promise.resolve()
  private readonly lifetime = new AbortController()

  constructor(private readonly handle: AgentHandle, private readonly executor: ProposalExecutor) {}

  /** Session identity and event history belong to the standard Agent. */
  get agent(): AgentHandle['agent'] {
    return this.handle.agent
  }

  /** Submit one bounded turn. Waiting in the queue counts against the caller's deadline. */
  propose(input: Omit<ProposalInput, 'system'>, signal: AbortSignal): Promise<ProposalTurn> {
    const active = AbortSignal.any([signal, this.lifetime.signal])
    const work = this.tail.then(() => this.turn(input, active))
    this.tail = work.then(() => undefined, () => undefined)
    return raceAbort(work, active)
  }

  private async turn(input: Omit<ProposalInput, 'system'>, signal: AbortSignal): Promise<ProposalTurn> {
    signal.throwIfAborted()
    const agent = this.agent
    let output: ProposalTurn | undefined
    let failure: unknown
    let completed = false
    const onAbort = () => agent.cancel({ kind: 'parent' })
    const stopConfig = agent.ctx.on('agent/request', async ({ agent: owner }, next) => {
      const config = await next()
      return owner === agent ? { ...config, maxTokens: input.maxOutputTokens } : config
    })
    const stopError = agent.ctx.on('agent/error', (event) => {
      if (event.agent === agent) failure = event.error
    })
    const stopEvents = agent.ctx.on('session/event', (session, event) => {
      if (session !== agent.session) return
      if (event.type === 'turn/end') completed = event.data.reason.kind === 'completed'
      if (event.type !== 'assistant/message') return
      const { message, usage } = event.data
      output = {
        turn: event.data.turn,
        text: message.content.filter(block => block.type === 'text').map(block => block.text).join(''),
        calls: message.content.filter(block => block.type === 'tool-call'),
        ...usage === undefined ? {} : { usage },
      }
    })
    this.executor.schemas = input.tools
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      agent.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: input.user }] }))
      await agent.whenIdle()
      signal.throwIfAborted()
      if (failure !== undefined) throw failure
      if (!completed || output === undefined) throw new Error('Proposal turn did not complete')
      return output
    } finally {
      signal.removeEventListener('abort', onAbort)
      this.executor.schemas = []
      stopEvents()
      stopError()
      stopConfig()
    }
  }

  /** Cancel the active turn and prevent queued work from re-entering this Agent. */
  async dispose(): Promise<void> {
    this.lifetime.abort()
    await this.tail
    await this.handle.dispose()
  }
}
