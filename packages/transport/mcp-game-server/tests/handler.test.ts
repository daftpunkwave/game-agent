/**
 * Responsibilities: Verify the MCP binding of a game service: tool listing with reserved tools, receipt and status shapes, event pages, the idempotency key from `_meta`, account binding per request, and service failures reported as tool errors.
 * Contracts: Uses an in-test `GameService` double and the real MCP client over an in-process `fetch`; no sockets.
 * Constraints: Deterministic.
 */
import { describe, expect, it } from 'vitest'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import type { CommandStatus, JsonObject, JsonValue } from '@game-agent/contracts'
import { createMcpGameHandler, type GameService, type GameServiceReceipt } from '../src/index.ts'

class RecordingService implements GameService {
  readonly calls: { accountId: string; action: string; args: JsonObject; key: string | undefined }[] = []
  actions() {
    return [
      { name: 'build', description: 'Build something.', parameters: { type: 'object' as const, properties: { what: { type: 'string' as const } } }, consumesResources: true },
      { name: 'get_state', description: 'Collides with a reserved tool.', parameters: { type: 'object' as const }, consumesResources: false },
    ]
  }
  execute(accountId: string, action: string, args: JsonObject, key: string | undefined): GameServiceReceipt {
    this.calls.push({ accountId, action, args, key })
    if (args['what'] === 'explode') throw new Error('database unavailable')
    return { receipt: 'accepted', correlationId: `c-${accountId}`, expectedSettleAt: 500 }
  }
  snapshot(accountId: string) {
    return { city: { owner: accountId } }
  }
  readEvents(_accountId: string, cursor: JsonValue) {
    return { events: cursor === null ? [{ eventId: 'e1', type: 'built', occurredAt: 1, fields: { what: 'hut' } }] : [], cursor: 1, hasMore: false, gap: false }
  }
  commandStatus(accountId: string, correlationId: string): CommandStatus {
    return correlationId === `c-${accountId}` ? { kind: 'succeeded', outcome: { done: true } } : { kind: 'unknown' }
  }
}

async function connect(service: GameService, accountId: string, errors: Error[] = []) {
  const handler = createMcpGameHandler({ service, serverName: 'test-game', serverVersion: '1.0.0', onError: (error) => errors.push(error) })
  const client = new Client({ name: 'test', version: '0.0.0' }, { capabilities: {} })
  await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1/mcp'), { fetch: (input, init) => handler.handle(new Request(input, init), accountId) }))
  return { handler, client }
}

describe('createMcpGameHandler', () => {
  it('lists reserved tools first and drops game actions that collide with them', async () => {
    const { handler, client } = await connect(new RecordingService(), 'acc-1')
    expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(['get_state', 'poll_events', 'command_status', 'build'])
    expect(((await client.callTool({ name: 'get_state', arguments: {} })).structuredContent)).toEqual({ accountId: 'acc-1', city: { owner: 'acc-1' } })
    await client.close()
    await handler.close()
  })

  it('maps receipts, events, and statuses, and forwards the idempotency key', async () => {
    const service = new RecordingService()
    const { handler, client } = await connect(service, 'acc-2')
    const receipt = await client.callTool({ name: 'build', arguments: { what: 'hut' }, _meta: { 'game-agent/idempotencyKey': 'k-9' } })
    expect(receipt.structuredContent).toEqual({ receipt: 'accepted', correlationId: 'c-acc-2', expectedSettleAt: 500, accountId: 'acc-2' })
    await client.callTool({ name: 'build', arguments: { what: 'wall' } })
    expect(service.calls.map((item) => [item.accountId, item.key])).toEqual([['acc-2', 'k-9'], ['acc-2', undefined]])
    const events = await client.callTool({ name: 'poll_events', arguments: { cursor: null } })
    expect(events.structuredContent).toEqual({ accountId: 'acc-2', cursor: 1, events: [{ eventId: 'e1', type: 'built', occurredAt: 1, fields: { what: 'hut' }, accountId: 'acc-2' }], hasMore: false, gap: false })
    expect((await client.callTool({ name: 'command_status', arguments: { correlationId: 'c-acc-2' } })).structuredContent).toEqual({ accountId: 'acc-2', status: 'succeeded', outcome: { done: true } })
    expect((await client.callTool({ name: 'command_status', arguments: { correlationId: 'c-acc-1' } })).structuredContent).toEqual({ accountId: 'acc-2', status: 'unknown' })
    await client.close()
    await handler.close()
  })

  it('reports a failing service as a tool error without exposing a stack', async () => {
    const errors: Error[] = []
    const { handler, client } = await connect(new RecordingService(), 'acc-3', errors)
    const failed = await client.callTool({ name: 'build', arguments: { what: 'explode' } })
    expect(failed.isError).toBe(true)
    expect(failed.content).toEqual([{ type: 'text', text: 'the game could not process build: database unavailable' }])
    expect(errors.map((error) => error.message)).toEqual(['database unavailable'])
    const badStatus = await client.callTool({ name: 'command_status', arguments: { correlationId: 7 } })
    expect(badStatus.isError).toBe(true)
    await client.close()
    await handler.close()
  })
})
