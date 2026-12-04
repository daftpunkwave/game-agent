/**
 * Responsibilities: Execute OpenAI-compatible model calls with the configured wire protocol.
 * Contracts: Resolve the model locally and normalize streaming and JSON-only compatible replies.
 * Constraints: Block redirects and release stalled provider streams on deadline or cancellation.
 */
import type { AttachmentStore } from '@game-agent/attachment'
import { attributionHeaders, LlmAdapter, LlmError, resolveRetryPolicy } from '@game-agent/llm'
import type { BuiltinLlmFailureCode, GenerateOptions, LlmResolvedModelInfo, StreamChunk } from '@game-agent/llm'
import { catalogModelInfo, DEFAULT_STREAM_IDLE_TIMEOUT_MS, readServerEvents } from '@game-agent/llm-messages'
import { idleWatchdog, timeoutOf } from '@game-agent/timeout'
import type { ProviderProfile, Protocol } from './config.ts'
import { openAiRequest } from './openai-request.ts'
import { fields, OpenAiStream } from './openai-stream.ts'

const OPENAI_IDLE = 'OPENAI_IDLE'
const DEFAULT_CONTEXT_WINDOW = 128_000
const DEFAULT_MAX_TOKENS = 4096

/** One resolved route; an in-flight call keeps the connection it prepared. */
export class OpenAiAdapter extends LlmAdapter {
  constructor(
    private readonly profile: ProviderProfile,
    private readonly protocol: Exclude<Protocol, 'anthropic-messages'>,
    private readonly endpoint: string,
    private readonly credentials: () => Promise<Readonly<Record<string, string>>>,
    private readonly attachments: () => AttachmentStore | undefined,
  ) { super() }

  override providerRetryPolicy() { return resolveRetryPolicy(this.profile.retryPolicy, 'OpenAI provider retry policy') }

  override async listModels(provider: string) {
    await this.credentials()
    return (this.profile.models ?? []).map(model => catalogModelInfo(provider, model))
  }

  override resolveModel(provider: string, id: string): Promise<LlmResolvedModelInfo> {
    const model = this.profile.models?.find(model => model.id === id)
    return Promise.resolve({
      ...catalogModelInfo(provider, model ?? { id }),
      context: { contextWindow: model?.contextWindow ?? this.profile.defaultContextWindow ?? DEFAULT_CONTEXT_WINDOW },
      defaultMaxTokens: model?.maxTokens ?? this.profile.maxTokens ?? DEFAULT_MAX_TOKENS,
    })
  }

  async * stream(options: GenerateOptions<string>): AsyncGenerator<StreamChunk> {
    const abandoned = new AbortController()
    const signal = options.signal === undefined ? abandoned.signal : AbortSignal.any([options.signal, abandoned.signal])
    using watchdog = idleWatchdog(signal, DEFAULT_STREAM_IDLE_TIMEOUT_MS, OPENAI_IDLE)
    const iterator = this.request(options, watchdog.signal, () => { watchdog.pulse() })
    try {
      while (true) {
        const next = await watchdog.next(iterator)
        if (next.done) return
        yield next.value
      }
    } catch (error) {
      if (timeoutOf(watchdog.signal, OPENAI_IDLE) !== undefined) throw new LlmError('OpenAI stream idle timeout', 'TIMEOUT')
      if (options.signal?.aborted) throw new LlmError('OpenAI request aborted', 'ABORTED')
      if (error instanceof LlmError) throw error
      throw new LlmError('OpenAI transport failed', 'TRANSPORT', { cause: error })
    } finally {
      abandoned.abort()
      void iterator.return(undefined).catch(() => {})
    }
  }

  private async * request(options: GenerateOptions<string>, signal: AbortSignal, activity: () => void): AsyncGenerator<StreamChunk> {
    const isResponses = this.protocol === 'openai-responses'
    const body = await openAiRequest(this.protocol, this.endpoint, options, this.attachments(), signal)
    const credentials = await this.credentials()
    const response = await fetch(this.endpoint + (isResponses ? '/responses' : '/chat/completions'), {
      method: 'POST', redirect: 'error', signal, body: JSON.stringify(body),
      headers: { ...attributionHeaders(), ...credentials, 'content-type': 'application/json', accept: 'text/event-stream' },
    })
    if (!response.ok) {
      await response.body?.cancel()
      const status = response.status
      const code: BuiltinLlmFailureCode = status === 401 || status === 403 ? 'AUTH'
        : status === 429 ? 'RATE_LIMIT' : status >= 500 ? 'SERVER' : `HTTP_${status}`
      throw new LlmError('OpenAI endpoint returned HTTP ' + status, code, { status })
    }
    const stream = new OpenAiStream()
    const translate = (data: unknown): Iterable<StreamChunk> => {
      const row = fields(data)
      if (row === undefined) throw new LlmError('OpenAI response is not an object', 'MALFORMED_RESPONSE')
      return isResponses ? stream.responses(row) : stream.chat(row)
    }
    if (response.headers.get('content-type')?.includes('text/event-stream')) {
      if (response.body === null) throw new LlmError('OpenAI response has no body', 'EMPTY_RESPONSE')
      for await (const frame of readServerEvents(response.body, activity)) {
        if (frame.data === '[DONE]') break
        let value: unknown
        try { value = JSON.parse(frame.data) }
        catch { throw new LlmError('OpenAI stream contains invalid JSON', 'MALFORMED_RESPONSE') }
        yield* translate(value)
        if (isResponses && stream.complete) break
      }
    } else {
      let value: unknown
      try { value = await response.json() }
      catch { throw new LlmError('OpenAI endpoint did not return a response object', 'MALFORMED_RESPONSE') }
      yield* translate(value)
    }
    yield* stream.finish(isResponses ? { endpoint: this.endpoint, model: options.model } : undefined)
  }
}
