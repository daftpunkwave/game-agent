/**
 * Responsibilities: Translate Chat Completions and Responses events into the LLM stream contract.
 * Contracts: Each block has a stable index and the stream emits one terminal outcome after usage.
 * Constraints: Tool arguments stay raw until the runtime validates and dispatches the call.
 */
import { brandString } from '@game-agent/brand'
import { LlmError } from '@game-agent/llm'
import type { ContentBlock, FinishReason, StreamChunk, TokenUsage, ToolCallId } from '@game-agent/llm'

/** A decoded object from a provider frame, when the shape admits field reads. */
export function fields(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function list(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : []
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function usage(value: unknown, responses: boolean): TokenUsage | undefined {
  const row = fields(value)
  const input = count(row?.[responses ? 'input_tokens' : 'prompt_tokens'])
  const output = count(row?.[responses ? 'output_tokens' : 'completion_tokens'])
  if (input === undefined || output === undefined) return
  const cached = count(fields(row?.[responses ? 'input_tokens_details' : 'prompt_tokens_details'])?.cached_tokens)
  const reasoning = count(fields(row?.[responses ? 'output_tokens_details' : 'completion_tokens_details'])?.reasoning_tokens)
  return {
    inputTokens: input - (cached ?? 0), outputTokens: output, totalTokens: input + output,
    ...cached === undefined || cached > input ? { inputTokens: input } : { cacheReadTokens: cached },
    ...reasoning === undefined || reasoning > output ? {} : { reasoningTokens: reasoning },
  }
}

interface TextOutput { index: number; type: 'text' | 'reasoning'; text: string }
interface FunctionOutput { index: number; type: 'tool-call'; id: string; name: string; args: string }

export interface ResponsesReasoningItem {
  readonly type: 'reasoning'
  readonly id: string
  readonly encrypted_content: string
  readonly summary: readonly { type: 'summary_text'; text: string }[]
}

/** Keep native, encrypted reasoning items for a later request to the same route. */
export function reasoningItem(value: unknown): ResponsesReasoningItem | undefined {
  const item = fields(value)
  if (item?.type !== 'reasoning' || typeof item.id !== 'string' || typeof item.encrypted_content !== 'string') return
  return {
    type: 'reasoning', id: item.id, encrypted_content: item.encrypted_content,
    summary: list(item.summary).flatMap(value => {
      const line = fields(value)
      return line?.type === 'summary_text' && typeof line.text === 'string' ? [{ type: 'summary_text', text: line.text }] : []
    }),
  }
}

/** Accumulate interleaved blocks within one provider response. */
export class OpenAiStream {
  private readonly blocks = new Map<string, TextOutput | FunctionOutput>()
  private tokenUsage: TokenUsage | undefined
  private stop: string | undefined
  private reasoning: ResponsesReasoningItem[] = []

  get complete(): boolean { return this.stop !== undefined }

  private * text(key: string, type: TextOutput['type'], delta: unknown): Generator<StreamChunk> {
    if (typeof delta !== 'string' || delta === '') return
    let block = this.blocks.get(key) as TextOutput | undefined
    if (block === undefined) {
      block = { index: this.blocks.size, type, text: '' }
      this.blocks.set(key, block)
      yield { type: 'block-start', index: block.index, blockType: type }
    }
    block.text += delta
    yield { type: type === 'text' ? 'text-delta' : 'reasoning-delta', index: block.index, text: delta }
  }

  private * tool(
    key: string, id: unknown, name: unknown, args: unknown, complete = false,
  ): Generator<StreamChunk> {
    let block = this.blocks.get(key) as FunctionOutput | undefined
    if (block === undefined) {
      block = { index: this.blocks.size, type: 'tool-call', id: '', name: '', args: '' }
      this.blocks.set(key, block)
      yield { type: 'block-start', index: block.index, blockType: block.type }
    }
    if (typeof id === 'string') block.id = id
    if (typeof name === 'string') block.name = complete ? name : block.name + name
    const previous = block.args
    if (typeof args === 'string') block.args = complete ? args : previous + args
    if (block.id) yield {
      type: 'tool-call-delta', index: block.index, id: brandString<ToolCallId>(block.id),
      ...block.name ? { name: block.name } : {},
      argumentsDelta: block.args.startsWith(previous) ? block.args.slice(previous.length) : '',
    }
  }

  * chat(row: Record<string, unknown>): Generator<StreamChunk> {
    if (row.error !== undefined) throw new LlmError('OpenAI Chat returned an error event', 'INVALID_RESPONSE')
    this.tokenUsage = usage(row.usage, false) ?? this.tokenUsage
    const choice = fields(list(row.choices)[0])
    const delta = fields(choice?.delta) ?? fields(choice?.message)
    yield* this.text('chat-text', 'text', delta?.content)
    yield* this.text('chat-text', 'text', delta?.refusal)
    yield* this.text('chat-reasoning', 'reasoning', delta?.reasoning_content ?? delta?.reasoning)
    for (const [index, value] of list(delta?.tool_calls).entries()) {
      const tool = fields(value)
      if (tool === undefined) continue
      const fn = fields(tool.function)
      yield* this.tool('tool-' + (count(tool.index) ?? index), tool.id, fn?.name, fn?.arguments)
    }
    if (typeof choice?.finish_reason === 'string') this.stop = choice.finish_reason
  }

  * responses(row: Record<string, unknown>): Generator<StreamChunk> {
    const type = row.type
    if (type === 'error' || type === 'response.failed' || row.status === 'failed') {
      throw new LlmError('OpenAI Responses returned a failed response', 'INVALID_RESPONSE')
    }
    const key = String(row.output_index)
    const contentKey = 'text-' + key + '-' + String(row.content_index)
    if (type === 'response.output_text.delta' || type === 'response.refusal.delta') {
      yield* this.text(contentKey, 'text', row.delta)
    } else if (type === 'response.output_item.added' || type === 'response.output_item.done') {
      const item = fields(row.item)
      if (item?.type === 'function_call') {
        yield* this.tool('tool-' + key, item.call_id, item.name, item.arguments, true)
      }
    } else if (type === 'response.function_call_arguments.delta' || type === 'response.function_call_arguments.done') {
      yield* this.tool('tool-' + key, undefined, undefined, row.delta ?? row.arguments, type.endsWith('.done'))
    } else if (type === 'response.completed' || type === 'response.incomplete'
      || row.status === 'completed' || row.status === 'incomplete') {
      const response = fields(row.response) ?? row
      this.tokenUsage = usage(response.usage, true)
      this.reasoning = list(response.output).flatMap(value => reasoningItem(value) ?? [])
      for (const [index, value] of list(response.output).entries()) {
        const item = fields(value)
        if (item?.type === 'function_call') {
          yield* this.tool('tool-' + index, item.call_id, item.name, item.arguments, true)
        } else if (item?.type === 'message') {
          for (const [part, value] of list(item.content).entries()) {
            const partKey = 'text-' + index + '-' + part
            const content = fields(value)
            if (!this.blocks.has(partKey)) yield* this.text(partKey, 'text', content?.text ?? content?.refusal)
          }
        }
      }
      this.stop = type === 'response.incomplete' || row.status === 'incomplete'
        ? String(fields(response.incomplete_details)?.reason ?? 'incomplete') : 'stop'
    }
  }

  * finish(responsesRoute?: { endpoint: string; model: string }): Generator<StreamChunk> {
    if (this.stop === undefined) throw new LlmError('OpenAI stream closed before its terminal response', 'STREAM_CLOSED')
    if (this.stop === 'content_filter') throw new LlmError('The provider refused the response', 'CONTENT_REFUSED')
    if (!['stop', 'length', 'max_output_tokens', 'tool_calls'].includes(this.stop)) {
      throw new LlmError('The provider returned an unrecognized finish reason', 'INVALID_RESPONSE')
    }
    let hasTools = false
    for (const output of this.blocks.values()) {
      let block: ContentBlock
      if (output.type === 'tool-call') {
        if (!output.id || !output.name) throw new LlmError('OpenAI tool call has no id or name', 'MALFORMED_RESPONSE')
        hasTools = true
        block = { type: 'tool-call', id: brandString<ToolCallId>(output.id), name: output.name, arguments: output.args }
      } else block = { type: output.type, text: output.text }
      yield { type: 'block-end', index: output.index, block }
    }
    if (this.tokenUsage !== undefined) yield { type: 'usage', usage: this.tokenUsage }
    const reason: FinishReason = this.stop === 'length' || this.stop === 'max_output_tokens'
      ? { kind: 'max-tokens' } : { kind: hasTools ? 'tool-calls' : 'stop' }
    yield {
      type: 'finish', reason,
      ...this.reasoning.length === 0 || responsesRoute === undefined ? {} : { replayState: {
        response: { kind: 'openai-responses', version: 1, ...responsesRoute, items: this.reasoning },
      } },
    }
  }
}
