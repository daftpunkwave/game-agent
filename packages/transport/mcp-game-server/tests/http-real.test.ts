/**
 * Responsibilities: Verify command delivery through a real local HTTP socket and the MCP client/server pair.
 * Contracts: An external caller receives the advertised action, sends one command, and observes the server-side account binding.
 * Constraints: Uses loopback only and closes the server and MCP session after each test.
 */
import http from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { ActionSpec, CommandStatus, JsonObject, JsonValue } from '@game-agent/contracts'
import { createMcpGameHandler, type GameService, type GameServiceEventPage, type GameServiceReceipt, type GameServiceSnapshot } from '../src/index.ts'

class SocketService implements GameService {
  readonly calls: { accountId: string; action: string; args: JsonObject; key?: string }[] = []
  actions(): readonly ActionSpec[] {
    return [{ name: 'gather', description: 'Gather.', parameters: { type: 'object' }, consumesResources: false }]
  }
  execute(accountId: string, action: string, args: JsonObject, key: string | undefined): GameServiceReceipt {
    this.calls.push({ accountId, action, args, ...(key === undefined ? {} : { key }) })
    return { receipt: 'completed', outcome: { delivered: true } }
  }
  snapshot(_accountId: string): GameServiceSnapshot { return { city: { ready: true } } }
  readEvents(_accountId: string, _cursor: JsonValue): GameServiceEventPage { return { events: [], cursor: null, hasMore: false, gap: false } }
  commandStatus(_accountId: string, _correlationId: string): CommandStatus { return { kind: 'unknown' } }
}

let server: http.Server | undefined
let client: Client | undefined
let handler: ReturnType<typeof createMcpGameHandler> | undefined

afterEach(async () => {
  await client?.close()
  await handler?.close()
  await new Promise<void>(resolve => server?.close(() => resolve()) ?? resolve())
  client = undefined
  handler = undefined
  server = undefined
})

describe('MCP HTTP socket boundary', () => {
  it('delivers an external command through loopback HTTP', async () => {
    const service = new SocketService()
    handler = createMcpGameHandler({ service, serverName: 'socket-test', serverVersion: '1.0.0' })
    server = http.createServer(async (nodeRequest, nodeResponse) => {
      const chunks: Buffer[] = []
      for await (const chunk of nodeRequest) chunks.push(Buffer.from(chunk))
      const headers = new Headers()
      for (const [key, value] of Object.entries(nodeRequest.headers)) if (typeof value === 'string') headers.set(key, value)
      const method = nodeRequest.method ?? 'GET'
      const request = new Request(`http://127.0.0.1${nodeRequest.url}`, { method, headers, ...(method === 'GET' || chunks.length === 0 ? {} : { body: Buffer.concat(chunks) }) })
      const response = await handler!.handle(request, 'account-http')
      nodeResponse.writeHead(response.status, Object.fromEntries(response.headers.entries()))
      nodeResponse.end(Buffer.from(await response.arrayBuffer()))
    })
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('socket address unavailable')
    client = new Client({ name: 'external-takeover-test', version: '1.0.0' }, { capabilities: {} })
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp`)))
    const result = await client.callTool({ name: 'gather', arguments: { resource: 'wood' }, _meta: { 'game-agent/idempotencyKey': 'external-1' } })
    expect(result.structuredContent).toMatchObject({ receipt: 'completed', accountId: 'account-http' })
    expect(service.calls).toEqual([{ accountId: 'account-http', action: 'gather', args: { resource: 'wood' }, key: 'external-1' }])
  })
})
