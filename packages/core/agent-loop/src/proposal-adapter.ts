/**
 * Project one loop step onto a bounded completion and stream its proposals.
 * @module game-agent-agent-loop/proposal-adapter
 */

import { randomUUID } from 'node:crypto'
import { LlmAdapter, LlmError, ToolCallId } from '@game-agent/llm'
import type { GenerateOptions, StreamChunk, TokenUsage, ToolSchema } from '@game-agent/llm'
import { extractTextContent } from '@game-agent/llm/message'
import { raceAbort } from './abort.ts'

/** The current decision's instructions, observation, and admitted tools. */
export interface ProposalInput {
  readonly system: string
  readonly user: string
  readonly tools: readonly ToolSchema[]
  readonly maxOutputTokens: number
}

/** Preserve raw arguments so the tool executor can report malformed calls. */
export interface ProposalOutput {
  readonly text: string
  readonly calls: readonly { readonly name: string; readonly arguments: string }[]
  readonly usage?: TokenUsage
}

/** Expose a single-completion provider through the loop's streaming interface. */
export class ProposalAdapter extends LlmAdapter {
  constructor(private readonly complete: (request: ProposalInput, signal: AbortSignal) => Promise<ProposalOutput>) {
    super()
  }

  /** Earlier observations and tool results stay in the session history. */
  override async * stream(options: GenerateOptions<string>): AsyncGenerator<StreamChunk> {
    const signal = options.signal ?? new AbortController().signal
    signal.throwIfAborted()
    const system = options.messages.find(message => message.role === 'system')
    const user = options.messages.findLast(message => message.role === 'user')
    if (user === undefined || options.maxTokens === undefined) {
      throw new LlmError('A proposal requires a user message and an output token limit', 'INVALID_REQUEST')
    }
    const completion = this.complete({
      system: system === undefined ? options.system ?? '' : extractTextContent(system.content, { separator: '\n\n' }),
      user: extractTextContent(user.content),
      tools: options.tools ?? [],
      maxOutputTokens: options.maxTokens,
    }, signal)
    const response = await raceAbort(completion, signal)
    signal.throwIfAborted()

    if (response.text) yield { type: 'text-delta', index: 0, text: response.text }
    for (const [index, call] of response.calls.entries()) {
      yield {
        type: 'tool-call-delta',
        index: index + 1,
        id: ToolCallId(randomUUID()),
        name: call.name,
        argumentsDelta: call.arguments,
      }
    }
    if (response.usage !== undefined) yield { type: 'usage', usage: response.usage }
    yield { type: 'finish', reason: { kind: response.calls.length > 0 ? 'tool-calls' : 'stop' } }
  }
}
