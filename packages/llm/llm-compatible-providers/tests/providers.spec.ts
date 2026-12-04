/**
 * Responsibilities: Exercise the compatible provider registry over local HTTP.
 * Contracts: The selected API controls the endpoint, request carrier, and parsed stream.
 * Constraints: Use only fixture credentials and loopback endpoints.
 */
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import { once } from 'node:events'
import { expect, it, onTestFinished } from 'vitest'
import { Context } from '@game-agent/kernel'
import LlmRuntime from '@game-agent/llm'
import { createAssistantMessage, createToolResultMessage, type StreamChunk, type ToolCallId } from '@game-agent/llm'
import { brandString } from '@game-agent/brand'
import * as compatible from '../src/index.ts'
import { endpointRoot } from '../src/config.ts'
import { liveConfig } from '../../../settings/settings/tests/live-config.ts'

const chat = {
  choices: [{ delta: { content: 'Chat output' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 12, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens: 2 },
}
const functionCall = { type: 'function_call', call_id: 'call_demo', name: 'inspect', arguments: '{"value":7}' }
const reasoning = { type: 'reasoning', id: 'rs_demo', encrypted_content: 'encrypted-fixture', summary: [] }

async function collect<T>(iterable: AsyncIterable<T>): Promise<T[]> {
  const items: T[] = []
  for await (const item of iterable) items.push(item)
  return items
}

function sse(response: ServerResponse, ...events: unknown[]): void {
  response.writeHead(200, { 'content-type': 'text/event-stream' })
  response.end(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''))
}

async function rig() {
  const seen: { url: string; authorization?: string | undefined; body?: Record<string, unknown> }[] = []
  const server = createServer(async (request, response) => {
    const url = request.url ?? ''
    const authorization = request.headers.authorization
    if (request.method === 'GET') {
      seen.push({ url, authorization })
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ data: [{ id: 'fixture', name: 'Fixture' }] }))
      return
    }
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const body = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>
    seen.push({ url, authorization, body })
    if (url === '/v1/chat/completions') {
      sse(response, chat)
    } else if (url === '/v1/responses') {
      sse(response,
        { type: 'response.output_item.added', output_index: 1, item: { ...functionCall, arguments: '' } },
        { type: 'response.function_call_arguments.delta', output_index: 1, delta: functionCall.arguments },
        { type: 'response.completed', response: {
          status: 'completed', output: [reasoning, functionCall], usage: { input_tokens: 10, output_tokens: 3 },
        } },
      )
    } else { response.writeHead(404).end() }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (typeof address !== 'object' || address === null) throw new Error('Missing fixture address')
  const endpoint = 'http://127.0.0.1:' + address.port + '/v1'
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await new Promise<void>(resolve => server.close(() => { resolve() }))
  })
  ctx.provide('credentials', {
    resolve: async (ref: string) => ref === 'MODEL_FIXTURE_API_KEY' ? { value: 'fixture-api-key' } : undefined,
  } as never)
  await ctx.plugin(LlmRuntime)
  const live = await liveConfig(ctx, compatible, {})
  const providers = {
    chat: { api: 'openai-completions', baseURL: endpoint, apiKeyEnv: 'MODEL_FIXTURE_API_KEY', models: [{ id: 'fixture' }] },
    responses: { api: 'openai-responses', baseURL: endpoint, apiKeyEnv: 'MODEL_FIXTURE_API_KEY', models: [{ id: 'fixture' }] },
  }
  await live.replace({ providers })
  return { ctx, live, seen, endpoint, providers }
}

it('normalizes an API root without treating empty query or fragment delimiters as part of its path', () => {
  expect(endpointRoot('HTTPS://Relay.Example/proxy/v1///')).toBe('https://relay.example/proxy/v1')
  expect(endpointRoot('http://127.0.0.1:5000/')).toBe('http://127.0.0.1:5000')
  for (const delimiter of ['?', '#']) {
    expect(() => endpointRoot('https://relay.example/v1' + delimiter)).toThrow('Provider base URL')
  }
})

it('routes Chat to Chat Completions, reports disjoint usage, and withdraws a deleted route', async () => {
  const { ctx, live, providers, seen } = await rig()
  expect(ctx.llm.listConfigurableProviders().map(entry => entry.provider)).toEqual(['chat', 'responses'])
  const stream = await collect(ctx.llm.stream({
    provider: 'chat', model: 'fixture', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
  }))
  expect(seen[0]).toMatchObject({
    url: '/v1/chat/completions', authorization: 'Bearer fixture-api-key',
    body: { model: 'fixture', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }] },
  })
  expect(stream).toContainEqual({ type: 'block-end', index: 0, block: { type: 'text', text: 'Chat output' } })
  expect(stream).toContainEqual({ type: 'usage', usage: { inputTokens: 8, outputTokens: 2, totalTokens: 14, cacheReadTokens: 4 } })
  expect(stream.at(-1)).toEqual({ type: 'finish', reason: { kind: 'stop' } })
  await live.replace({ providers: { responses: providers.responses } })
  expect(ctx.llm.listProviders().map(entry => entry.id)).toEqual(['responses'])
  expect(ctx.llm.listConfigurableProviders().map(entry => entry.provider)).toEqual(['responses'])
})

it('routes Responses function calls and replays their corresponding outputs and encrypted items', async () => {
  const { ctx, seen } = await rig()
  const stream = await collect(ctx.llm.stream({
    provider: 'responses', model: 'fixture', messages: [{ role: 'user', content: [{ type: 'text', text: 'inspect it' }] }],
    tools: [{ name: 'inspect', description: 'Inspect the fixture', parameters: { type: 'object' } }],
  }))
  const terminal = stream.at(-1) as Extract<StreamChunk, { type: 'finish' }>
  expect(terminal.reason).toEqual({ kind: 'tool-calls' })
  expect(seen[0]).toMatchObject({
    url: '/v1/responses', body: { store: false, tools: [{ type: 'function', name: 'inspect', strict: false }] },
  })
  const toolCallId = brandString<ToolCallId>('call_demo')
  const assistant = createAssistantMessage({
    source: { provider: 'responses', model: 'fixture', replayState: terminal.replayState },
    content: [{ type: 'tool-call', id: toolCallId, name: 'inspect', arguments: functionCall.arguments }],
  })
  await collect(ctx.llm.stream({
    provider: 'responses', model: 'fixture',
    messages: [assistant, createToolResultMessage({ callId: toolCallId, isError: false, content: [{ type: 'text', text: 'seven' }] })],
  }))
  expect(seen[1]?.body?.input).toEqual(expect.arrayContaining([
    reasoning, functionCall, { type: 'function_call_output', call_id: 'call_demo', output: 'seven' },
  ]))
})

it('uses a stored key for discovery only on the matching endpoint and protocol', async () => {
  const { ctx, seen, endpoint } = await rig()
  const discover = (baseURL: string) => ctx.llm.discoverModels(compatible.name, { provider: 'chat', baseURL, api: 'openai-completions' })
  expect(await discover(endpoint)).toEqual([{ id: 'fixture', name: 'Fixture' }])
  await discover(endpoint + '/another-deployment')
  expect(seen.map(row => [row.url, row.authorization])).toEqual([
    ['/v1/models', 'Bearer fixture-api-key'], ['/v1/another-deployment/models', undefined],
  ])
})
