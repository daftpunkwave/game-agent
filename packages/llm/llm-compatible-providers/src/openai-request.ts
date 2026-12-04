/**
 * Responsibilities: Project conversation history onto the two OpenAI-compatible request formats.
 * Contracts: Preserve text, images, function identifiers, arguments, and matching results.
 * Constraints: Responses history is sent explicitly, with provider-side storage disabled.
 */
import type { AttachmentStore, ImageAttachmentRef } from '@game-agent/attachment'
import { LlmError, textOnlyImageText } from '@game-agent/llm'
import type { ContentBlock, GenerateOptions, RequestMessage, ToolCallBlock } from '@game-agent/llm'
import { fields, reasoningItem } from './openai-stream.ts'

type OpenAiProtocol = 'openai-completions' | 'openai-responses'
type InputPart = { type: 'text'; text: string } | { type: 'image'; url: string }

/** Bound the encoded data carried by one request before reading attachment bytes. */
const MAX_IMAGE_BYTES = 24 * 1024 * 1024

function contentText(content: readonly ContentBlock[]): string {
  return content.flatMap(block => {
    if (block.type === 'text') return [block.text]
    if (block.type === 'image') return [textOnlyImageText(block.attachment)]
    return []
  }).join('\n')
}

function toolCalls(message: RequestMessage): ToolCallBlock[] {
  return message.content.filter((block): block is ToolCallBlock => block.type === 'tool-call')
}

function toolOutput(message: Extract<RequestMessage, { role: 'tool' }>): string {
  const text = contentText(message.content)
  return message.isError === true ? 'Tool error: ' + text : text
}

function callId(id: string): string {
  // Responses requires its call ids to use the call_ prefix. Keep ids stable across a model switch.
  return id.startsWith('call_') ? id : 'call_' + id
}

/** Prepare the native request body and resolve persisted images through the attachment store. */
export async function openAiRequest(
  protocol: OpenAiProtocol,
  endpoint: string,
  options: GenerateOptions<string>,
  attachments: AttachmentStore | undefined,
  signal: AbortSignal,
): Promise<Record<string, unknown>> {
  let bytes = 0
  const toImage = async (ref: ImageAttachmentRef): Promise<string> => {
    bytes += ref.bytes
    if (bytes > MAX_IMAGE_BYTES) throw new LlmError('OpenAI image request exceeds its inline byte limit', 'UNSUPPORTED_CONTENT')
    if (attachments === undefined) throw new LlmError('Image attachments are unavailable', 'UNSUPPORTED_CONTENT')
    const image = await attachments.readImage(ref, signal)
    return 'data:' + image.ref.mediaType + ';base64,' + Buffer.from(image.data).toString('base64')
  }
  const userParts = async (message: RequestMessage): Promise<InputPart[]> => {
    const content: InputPart[] = []
    for (const block of message.content) {
      if (block.type === 'text') content.push({ type: 'text', text: block.text })
      if (block.type === 'image') {
        content.push(block.offloaded === true
          ? { type: 'text', text: textOnlyImageText(block.attachment) }
          : { type: 'image', url: await toImage(block.attachment) })
      }
    }
    return content
  }
  const isResponses = protocol === 'openai-responses'
  const messages: Record<string, unknown>[] = []
  if (options.system) messages.push({ role: 'system', content: options.system })
  for (const message of options.messages) {
    signal.throwIfAborted()
    if (message.role === 'user') {
      const parts = await userParts(message)
      if (parts.length === 0) continue
      const content = parts.map(part => part.type === 'text'
        ? { type: isResponses ? 'input_text' : 'text', text: part.text }
        : isResponses ? { type: 'input_image', image_url: part.url, detail: 'auto' }
          : { type: 'image_url', image_url: { url: part.url } })
      messages.push({ role: 'user', content })
    } else if (message.role === 'tool') {
      messages.push(isResponses
        ? { type: 'function_call_output', call_id: callId(message.toolCallId), output: toolOutput(message) }
        : { role: 'tool', tool_call_id: message.toolCallId, content: toolOutput(message) })
    } else if (message.role === 'assistant') {
      const calls = toolCalls(message)
      const text = contentText(message.content)
      if (isResponses) {
        const replay = fields(fields(message.source.replayState)?.response)
        if (message.source.provider === options.provider && replay?.kind === 'openai-responses'
          && replay.version === 1 && replay.endpoint === endpoint && replay.model === options.model
          && Array.isArray(replay.items)) {
          for (const raw of replay.items) {
            const item = reasoningItem(raw)
            if (item !== undefined) messages.push({ ...item })
          }
        }
        if (text) messages.push({ role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] })
        for (const tool of calls) {
          messages.push({ type: 'function_call', call_id: callId(tool.id), name: tool.name, arguments: tool.arguments })
        }
      } else if (text || calls.length > 0) {
        messages.push({
          role: 'assistant', content: text || null,
          ...calls.length === 0 ? {} : { tool_calls: calls.map(tool => ({
            type: 'function', id: tool.id, function: { name: tool.name, arguments: tool.arguments },
          })) },
        })
      }
    } else {
      const text = contentText(message.content)
      if (text) messages.push({ role: message.role, content: text })
    }
  }
  const functions = options.tools?.map(({ name, description, parameters }) => ({ name, description, parameters }))
  const common = {
    model: options.model, stream: true,
    ...options.temperature === undefined ? {} : { temperature: options.temperature },
  }
  if (isResponses) {
    if (options.stop?.length) throw new LlmError('OpenAI Responses does not accept stop sequences', 'UNSUPPORTED_OPTION')
    return {
      ...common, input: messages, store: false, include: ['reasoning.encrypted_content'],
      ...options.maxTokens === undefined ? {} : { max_output_tokens: options.maxTokens },
      ...functions?.length ? { tools: functions.map(tool => ({ type: 'function', strict: false, ...tool })) } : {},
    }
  }
  return {
    ...common, messages, stream_options: { include_usage: true },
    ...options.maxTokens === undefined ? {} : { max_completion_tokens: options.maxTokens },
    ...options.stop?.length ? { stop: options.stop } : {},
    ...functions?.length ? { tools: functions.map(tool => ({ type: 'function', function: tool })) } : {},
  }
}
