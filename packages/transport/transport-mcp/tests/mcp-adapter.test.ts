/**
 * Responsibilities: Verify action listing, receipt and idempotency mapping, snapshots, status queries, and bounded pull-based events of the MCP adapter.
 * Contracts: Uses an in-test `McpSession` double; the real SDK is never contacted.
 * Constraints: Deterministic clock injected through configuration.
 */
import { describe, expect, it } from 'vitest'
import type { JsonObject, RawGameEvent, ResourceOwnerLease } from '@game-agent/contracts'
import { ManualClock } from '@game-agent/ports'
import { McpTransportAdapter, type McpSession, type McpToolInfo, type McpToolResult, type McpTransportConfig } from '../src/index.ts'

function fakeSession(handlers: Record<string, (args: JsonObject) => McpToolResult | Promise<McpToolResult>>, tools?: readonly McpToolInfo[]): McpSession & { calls: { name: string; args: JsonObject; meta?: JsonObject }[] } {
  const calls: { name: string; args: JsonObject; meta?: JsonObject }[] = []
  return {
    calls,
    async listTools() {
      return tools ?? Object.keys(handlers).map((name) => ({ name, description: `${name} tool`, inputSchema: { type: 'object' as const } }))
    },
    async callTool(name, args, _timeoutMs, _signal, meta) {
      calls.push({ name, args, ...(meta === undefined ? {} : { meta }) })
      const handler = handlers[name]
      if (handler === undefined) return { isError: true, text: `no tool ${name}` }
      return handler(args)
    },
    async close() {},
  }
}

const intent = (action: string) => ({ intentId: 'i1', agentId: 'farmer', action, args: {}, source: 'tree' as const, issuedAt: 0, idempotencyKey: 'farmer:i1' })

async function adapterFor(session: McpSession, overrides: Partial<McpTransportConfig> = {}) {
  const adapter = new McpTransportAdapter(
    {
      connection: { kind: 'streamable-http', url: 'http://127.0.0.1:18080/mcp' },
      agentId: 'farmer',
      snapshotTool: 'get_state',
      eventsTool: 'poll_events',
      statusTool: 'command_status',
      resourceConsumingTools: ['buy'],
      callTimeoutMs: 1000,
      clock: new ManualClock(42),
      ...overrides,
    },
    async () => session,
  )
  await adapter.connect()
  return adapter
}

describe('McpTransportAdapter', () => {
  it('drops a failed MCP session so the next connect can rebuild it without losing subscriptions or cursor', async () => {
    const first = fakeSession({ poll_events: async () => { throw new Error('socket closed') } })
    const second = fakeSession({ poll_events: () => ({ isError: false, text: '', structured: { cursor: 2, events: [{ eventId: 'e2', type: 'update' }] } }) })
    let opens = 0
    const adapter = new McpTransportAdapter({
      connection: { kind: 'streamable-http', url: 'http://127.0.0.1:18080/mcp' },
      agentId: 'farmer', snapshotTool: 'get_state', eventsTool: 'poll_events', callTimeoutMs: 1000,
    }, async () => opens++ === 0 ? first : second)
    const seen: string[] = []
    adapter.subscribe(event => seen.push(event.eventId))
    await adapter.connect()
    adapter.restoreEventCheckpoint({ cursor: 1, gap: false })
    await expect(adapter.poll()).rejects.toThrow('socket closed')
    await adapter.connect()
    await adapter.poll()
    expect(seen).toEqual(['e2'])
    expect(opens).toBe(2)
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 2, gap: false })
  })

  it('exposes game tools as actions and hides reserved tools', async () => {
    const adapter = await adapterFor(fakeSession({ get_state: () => ({ isError: false, text: '' }), poll_events: () => ({ isError: false, text: '' }), command_status: () => ({ isError: false, text: '' }), water: () => ({ isError: false, text: 'ok' }), buy: () => ({ isError: false, text: 'ok' }) }))
    const actions = await adapter.listActions()
    expect(actions.map((action) => `${action.name}:${action.consumesResources}`)).toEqual(['water:false', 'buy:true'])
  })

  it('merges server semantics with local spending restrictions and ignores unrelated metadata', async () => {
    const semantics = { expectedDurationMs: 100, exclusiveGroup: 'slot', completion: 'deferred' } as const
    const inputSchema = { type: 'object' } as const
    const session = fakeSession({}, [
      { name: 'get_state', description: 'Reserved.', inputSchema, meta: { 'game-agent/action': null } },
      { name: 'look', description: 'Legacy.', inputSchema, meta: { 'example/other': {} } },
      { name: 'reserve', description: 'Reserve.', inputSchema, meta: { 'game-agent/action': { semantics, consumesResources: true, tags: ['reservation'] } } },
      { name: 'buy', description: 'Buy.', inputSchema, meta: { 'game-agent/action': { semantics, consumesResources: false } } },
    ])
    const adapter = await adapterFor(session)
    expect(await adapter.listActions()).toEqual([
      { name: 'look', description: 'Legacy.', parameters: inputSchema, consumesResources: false },
      { name: 'reserve', description: 'Reserve.', parameters: inputSchema, consumesResources: true, tags: ['reservation'], semantics },
      { name: 'buy', description: 'Buy.', parameters: inputSchema, consumesResources: true, semantics },
    ])
  })

  it('closes the session when an action declares invalid metadata', async () => {
    const session = fakeSession({}, [
      { name: 'buy', description: 'Buy.', inputSchema: { type: 'object' }, meta: { 'game-agent/action': null } },
    ])
    const adapter = await adapterFor(session)
    await expect(adapter.listActions()).rejects.toThrow('Invalid game-agent/action metadata')
    await expect(adapter.send(intent('buy'))).rejects.toThrow('not connected')
    expect(session.calls).toEqual([])
  })

  it('rejects resource-consuming tool names that the server does not expose', async () => {
    const session = fakeSession({ get_state: () => ({ isError: false, text: '' }), water: () => ({ isError: false, text: 'ok' }) })
    let closed = false
    const originalClose = session.close.bind(session)
    session.close = async () => {
      closed = true
      await originalClose()
    }
    const adapter = await adapterFor(session)
    await expect(adapter.listActions()).rejects.toThrow('buy')
    expect(closed).toBe(true)
  })

  it('sends the intent idempotency key and declares server support only when configured', async () => {
    const session = fakeSession({ buy: () => ({ isError: false, text: 'ok' }) })
    const adapter = await adapterFor(session, { honorsIdempotencyKey: true })
    expect(adapter.capabilities.honorsIdempotencyKey).toBe(true)
    await adapter.send(intent('buy'))
    expect(session.calls[0]).toMatchObject({ meta: { 'game-agent/idempotencyKey': 'farmer:i1' } })
    expect((await adapterFor(fakeSession({ buy: () => ({ isError: false, text: 'ok' }) }))).capabilities.honorsIdempotencyKey).toBe(false)
  })

  it('sends the owner fence alongside the idempotency key', async () => {
    const session = fakeSession({ buy: () => ({ isError: false, text: 'ok' }) })
    const adapter = await adapterFor(session)
    expect(adapter.capabilities.supportsDispatchFence).toBe(false)
    const fence: ResourceOwnerLease = { agentId: 'farmer', ownerId: 'host-1', epoch: 2, fencingToken: 7, leaseUntil: 500 }
    await adapter.send({ ...intent('buy'), dispatchFence: fence })
    expect(session.calls[0]?.meta).toEqual({ 'game-agent/idempotencyKey': 'farmer:i1', 'game-agent/dispatchFence': fence })
    const fenced = await adapterFor(fakeSession({ buy: () => ({ isError: false, text: 'ok' }) }), { supportsDispatchFence: true })
    expect(fenced.capabilities.supportsDispatchFence).toBe(true)
  })

  it('maps structured receipts, plain text, and tool errors', async () => {
    const adapter = await adapterFor(
      fakeSession({
        march: () => ({ isError: false, text: 'queued', structured: { receipt: 'accepted', correlationId: 'm-9', expectedSettleAt: 5000 } }),
        water: () => ({ isError: false, text: 'Watered 12 crops' }),
        buy: () => ({ isError: true, text: 'Not enough gold' }),
      }),
    )
    expect(await adapter.send(intent('march'))).toEqual({ kind: 'accepted', correlationId: 'm-9', expectedSettleAt: 5000 })
    expect(await adapter.send(intent('water'))).toEqual({ kind: 'completed', outcome: 'Watered 12 crops' })
    expect(await adapter.send(intent('buy'))).toEqual({ kind: 'rejected', reason: 'Not enough gold' })
  })

  it('preserves explicit refusals, completion and legacy structured results', async () => {
    const adapter = await adapterFor(fakeSession({
      denied: () => ({ isError: true, text: 'Error', structured: { receipt: 'rejected', reason: 'Occupied' } }),
      done: () => ({ isError: false, text: '', structured: { receipt: 'completed', outcome: { ready: true } } }),
      legacy: () => ({ isError: false, text: '', structured: { ready: true } }),
    }))
    expect(await adapter.send(intent('denied'))).toEqual({ kind: 'rejected', reason: 'Occupied' })
    expect(await adapter.send(intent('done'))).toEqual({ kind: 'completed', outcome: { ready: true } })
    expect(await adapter.send(intent('legacy'))).toEqual({ kind: 'completed', outcome: { ready: true } })
  })

  it('propagates an uncertain command without sending a second request or disclosing diagnostics', async () => {
    const session = fakeSession({
      buy: () => ({ isError: true, text: 'private failure', structured: { receipt: 'in-doubt' } }),
      get_state: () => ({ isError: true, text: 'private failure' }),
      reserve: () => ({ isError: false, text: '', structured: { receipt: 'accepted', correlationId: ' ' } }),
    })
    const adapter = await adapterFor(session)
    await expect(adapter.send(intent('buy'))).rejects.toMatchObject({ code: 'MCP_COMMAND_UNCERTAIN', message: 'MCP command outcome is uncertain' })
    await expect(adapter.snapshot('farmer')).rejects.toMatchObject({ code: 'MCP_SNAPSHOT_FAILED', message: 'MCP snapshot tool failed' })
    await expect(adapter.send(intent('reserve'))).rejects.toMatchObject({ code: 'MCP_RECEIPT_INVALID' })
    expect(session.calls.map(call => call.name)).toEqual(['buy', 'get_state', 'reserve'])
  })

  it.each([
    { receipt: 'unsupported', isError: false },
    { receipt: null, isError: false },
    { receipt: 0, isError: false },
    { receipt: 'completed', isError: true },
    { receipt: 'accepted', isError: true },
  ])('rejects an ambiguous receipt ($receipt, isError=$isError) without retrying', async ({ receipt, isError }) => {
    const session = fakeSession({
      buy: () => ({ isError, text: 'Response', structured: { receipt, correlationId: 'c1' } }),
    })
    const adapter = await adapterFor(session)
    await expect(adapter.send(intent('buy'))).rejects.toMatchObject({ code: 'MCP_RECEIPT_INVALID' })
    expect(session.calls).toHaveLength(1)
  })

  it('reads snapshot views and command status', async () => {
    const adapter = await adapterFor(
      fakeSession({
        get_state: () => ({ isError: false, text: '', structured: { farm: { crops: 12 }, note: 'ignored' } }),
        command_status: (args) => ({ isError: false, text: '', structured: args['correlationId'] === 'm-1' ? { status: 'succeeded', outcome: { ok: true } } : { status: 'pending' } }),
      }),
    )
    expect(await adapter.snapshot('farmer')).toEqual({ agentId: 'farmer', takenAt: 42, views: { farm: { crops: 12 } } })
    expect(await adapter.queryCommand('m-1')).toEqual({ kind: 'succeeded', outcome: { ok: true } })
    expect(await adapter.queryCommand('m-2')).toEqual({ kind: 'pending' })
  })

  it('distinguishes explicit snapshots and patches from a legacy view named mode', async () => {
    const full = { mode: 'full', views: { map: { x: 1, y: 2 } } }
    const patch = { mode: 'patch', views: { map: { x: 3 } }, removed: [{ view: 'map', field: 'y' }] }
    const legacy = { mode: { active: true } }
    const snapshots = [full, patch, legacy]
    const adapter = await adapterFor(fakeSession({
      get_state: () => ({ isError: false, text: '', structured: { accountId: 'account-1', ...snapshots.shift() } }),
    }))
    const identity = { agentId: 'farmer', takenAt: 42 }
    expect(await adapter.snapshot('farmer')).toEqual({ ...identity, ...full })
    expect(await adapter.snapshot('farmer')).toEqual({ ...identity, ...patch })
    expect(await adapter.snapshot('farmer')).toEqual({ ...identity, views: legacy })
  })

  it.each([
    { mode: 'replace', views: {} },
    { mode: 'patch', views: [] },
    { mode: 'patch', views: { map: 'invalid' } },
    { mode: 'patch', views: {}, removed: [{ view: 'map', field: 5 }] },
    { mode: 'full', views: {}, removed: [{ view: 'map', field: 'x' }] },
  ])('rejects malformed snapshot metadata (%j)', async (structured) => {
    const adapter = await adapterFor(fakeSession({ get_state: () => ({ isError: false, text: '', structured }) }))
    await expect(adapter.snapshot('farmer')).rejects.toMatchObject({ code: 'MCP_SNAPSHOT_INVALID' })
  })

  it('distinguishes an unavailable query, a failed read, and an explicit unknown status', async () => {
    const unavailable = new McpTransportAdapter({
      connection: { kind: 'stdio', command: 'unused' }, agentId: 'a', snapshotTool: 'state', callTimeoutMs: 100,
    })
    expect(unavailable.capabilities.canQueryCommand).toBe(false)
    const replies: McpToolResult[] = [
      { isError: true, text: 'unavailable', structured: { status: 'succeeded' } },
      { isError: false, text: 'bad format' },
      { isError: false, text: '', structured: { status: 'unsupported' } },
      { isError: false, text: '', structured: { status: 'unknown' } },
      { isError: false, text: '', structured: { status: 'failed', reason: 'expired' } },
    ]
    const session = fakeSession({ command_status: () => replies.shift()! })
    const adapter = await adapterFor(session)
    expect(adapter.capabilities.canQueryCommand).toBe(true)
    await expect(adapter.queryCommand('c')).rejects.toMatchObject({ code: 'MCP_STATUS_FAILED' })
    await expect(adapter.queryCommand('c')).rejects.toMatchObject({ code: 'MCP_STATUS_INVALID' })
    await expect(adapter.queryCommand('c')).rejects.toMatchObject({ code: 'MCP_STATUS_INVALID' })
    expect(await adapter.queryCommand('c')).toEqual({ kind: 'unknown' })
    expect(await adapter.queryCommand('c')).toEqual({ kind: 'failed', reason: 'expired' })
    expect(session.calls).toEqual(Array.from({ length: 5 }, () => ({ name: 'command_status', args: { correlationId: 'c' } })))
  })

  it('polls events with a cursor and forwards them to subscribers', async () => {
    const session = fakeSession({
      poll_events: (args) =>
        args['cursor'] === null
          ? {
              isError: false,
              text: '',
              structured: {
                cursor: 7,
                events: [
                  { eventId: 'e1', type: 'attacked', fields: { by: 'p2' }, playerText: [{ speaker: 'p2', channel: 'world', text: 'Help' }, { speaker: 2, channel: 'world', text: 'bad' }, null] },
                  { bad: true },
                ],
              },
            }
          : { isError: false, text: '', structured: { cursor: 7, events: [] } },
    })
    const adapter = await adapterFor(session)
    const received: RawGameEvent[] = []
    adapter.subscribe((event) => received.push(event))
    await adapter.poll()
    await adapter.poll()
    expect(received).toEqual([
      {
        eventId: 'e1',
        agentId: 'farmer',
        type: 'attacked',
        occurredAt: 42,
        fields: { by: 'p2' },
        playerText: [{ speaker: 'p2', channel: 'world', text: 'Help' }],
      },
    ])
    expect(session.calls.map((call) => call.args)).toEqual([{ cursor: null }, { cursor: 7 }])
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 7, gap: true })
  })

  it('uses only valid server-provided speaker references', async () => {
    const line = { speaker: 'Robin', channel: 'local', text: 'I am player-2' }
    const playerText = [{ ...line, speakerRef: 'player-1' }, { ...line, speakerRef: ' ' }, { ...line, speakerRef: 42 }]
    const adapter = await adapterFor(fakeSession({
      poll_events: () => ({ isError: false, text: '', structured: { events: [{ eventId: 'e1', type: 'chat', playerText }], cursor: 1 } }),
    }))
    const received: RawGameEvent[] = []
    adapter.subscribe(event => received.push(event))
    await adapter.poll()
    expect(received[0]?.playerText).toEqual([{ ...line, speakerRef: 'player-1' }, line, line])
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 1, gap: false })
  })

  it('delivers retained pages and keeps a gap across clean pages and restarts until acknowledged', async () => {
    const session = fakeSession({
      poll_events: ({ cursor }) => {
        const page = cursor === 1
          ? { cursor: 8, events: [{ eventId: 'e8', type: 'update' }], hasMore: true, gap: true }
          : { cursor: { page: 9 }, events: [{ eventId: 'e9', type: 'update' }], hasMore: false, gap: false }
        return { isError: false, text: '', structured: page }
      },
    })
    const adapter = await adapterFor(session)
    adapter.restoreEventCheckpoint({ cursor: 1, gap: false })
    const seen: string[] = []
    adapter.subscribe(event => seen.push(event.eventId))
    await adapter.poll()
    expect(session.calls.map(call => call.args)).toEqual([{ cursor: 1 }, { cursor: 8 }])
    expect(seen).toEqual(['e8', 'e9'])
    const checkpoint = adapter.exportEventCheckpoint()
    expect(checkpoint).toEqual({ cursor: { page: 9 }, gap: true })

    const next = fakeSession({ poll_events: () => ({ isError: false, text: '', structured: { cursor: 10, events: [], gap: false } }) })
    const resumed = await adapterFor(next)
    resumed.restoreEventCheckpoint(checkpoint)
    const exported = checkpoint.cursor as JsonObject
    exported['page'] = 99
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: { page: 9 }, gap: true })
    resumed.subscribe(event => seen.push(event.eventId))
    await resumed.poll()
    expect(next.calls).toEqual([{ name: 'poll_events', args: { cursor: { page: 9 } } }])
    expect(resumed.exportEventCheckpoint()).toEqual({ cursor: 10, gap: true })
    resumed.acknowledgeEventGap()
    expect(resumed.exportEventCheckpoint()).toEqual({ cursor: 10, gap: false })
  })

  it('keeps the committed cursor on failed polls, invalid pages, and failed delivery', async () => {
    const replies: McpToolResult[] = [
      { isError: true, text: 'unavailable', structured: { cursor: 2, events: [] } },
      { isError: false, text: '', structured: { cursor: 2, events: [], gap: 'yes' } },
      { isError: false, text: '', structured: { cursor: 2 } },
      { isError: false, text: '', structured: { cursor: 2, events: [{ eventId: 'e2', type: 'update' }] } },
      { isError: false, text: '', structured: { cursor: 2, events: [{ eventId: 'e2', type: 'update' }] } },
    ]
    const session = fakeSession({ poll_events: () => replies.shift()! })
    const adapter = await adapterFor(session)
    adapter.restoreEventCheckpoint({ cursor: 1, gap: false })
    const stop = adapter.subscribe(() => { throw new Error('delivery failed') })
    await expect(adapter.poll()).rejects.toMatchObject({ code: 'MCP_EVENT_POLL_FAILED' })
    await expect(adapter.poll()).rejects.toMatchObject({ code: 'MCP_EVENT_PAGE_INVALID' })
    await expect(adapter.poll()).rejects.toMatchObject({ code: 'MCP_EVENT_PAGE_INVALID' })
    await expect(adapter.poll()).rejects.toThrow('delivery failed')
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 1, gap: false })
    stop()
    const seen: string[] = []
    adapter.subscribe(event => seen.push(event.eventId))
    await adapter.poll()
    expect(seen).toEqual(['e2'])
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 2, gap: false })
    expect(session.calls.map(call => call.args['cursor'])).toEqual([1, 1, 1, 1, 1])
  })

  it('drains event pages to the configured bound and reports pending pages', async () => {
    const session = fakeSession({
      poll_events: (args) => {
        if (args['cursor'] === null) return { isError: false, text: '', structured: { cursor: 1, events: [{ eventId: 'e1', type: 'chat', fields: {} }], hasMore: true } }
        if (args['cursor'] === 1) return { isError: false, text: '', structured: { cursor: 2, events: [{ eventId: 'e2', type: 'chat', fields: {} }], hasMore: true } }
        return { isError: false, text: '', structured: { cursor: 3, events: [{ eventId: 'e3', type: 'chat', fields: {} }], hasMore: false } }
      },
    })
    const adapter = await adapterFor(session, { maxPagesPerPoll: 2 })
    const received: RawGameEvent[] = []
    adapter.subscribe((event) => received.push(event))

    await adapter.poll()
    expect(received.map((event) => event.eventId)).toEqual(['e1', 'e2'])
    expect(adapter.hasPendingEvents()).toBe(true)
    await adapter.poll()
    expect(received.map((event) => event.eventId)).toEqual(['e1', 'e2', 'e3'])
    expect(adapter.hasPendingEvents()).toBe(false)
  })

  it('rejects more events when a later page omits its cursor', async () => {
    let pollCount = 0
    const session = fakeSession({
      poll_events: () => {
        pollCount += 1
        return pollCount === 1
          ? { isError: false, text: '', structured: { cursor: 1, events: [], hasMore: false } }
          : { isError: false, text: '', structured: { events: [], hasMore: true } }
      },
    })
    const adapter = await adapterFor(session, { maxPagesPerPoll: 1 })
    adapter.subscribe(() => {})
    await adapter.poll()
    await expect(adapter.poll()).rejects.toThrow('reported more events without advancing its cursor')
    expect(adapter.hasPendingEvents()).toBe(false)
    expect(session.calls.map((call) => call.args)).toEqual([{ cursor: null }, { cursor: 1 }])
  })

  it('keeps the previous cursor and gap flag when a recovery page lacks a cursor', async () => {
    const session = fakeSession({
      poll_events: () => ({ isError: false, text: '', structured: { gap: true, events: [{ eventId: 'e', type: 'update' }] } }),
    })
    const adapter = await adapterFor(session)
    adapter.restoreEventCheckpoint({ cursor: 8, gap: false })
    const received: RawGameEvent[] = []
    adapter.subscribe(event => received.push(event))
    await expect(adapter.poll()).rejects.toMatchObject({ code: 'MCP_EVENT_PAGE_INVALID' })
    expect(adapter.exportEventCheckpoint()).toEqual({ cursor: 8, gap: true })
    expect(received).toEqual([])
  })

  it('compares opaque object cursors without depending on property order', async () => {
    let pollCount = 0
    const adapter = await adapterFor(
      fakeSession({
        poll_events: () => {
          pollCount += 1
          return pollCount === 1
            ? { isError: false, text: '', structured: { cursor: { page: 1, token: 'cursor' }, events: [], hasMore: false } }
            : { isError: false, text: '', structured: { cursor: { token: 'cursor', page: 1 }, events: [], hasMore: true } }
        },
      }),
    )
    adapter.subscribe(() => {})
    await adapter.poll()
    await expect(adapter.poll()).rejects.toThrow('reported more events without advancing its cursor')
    expect(pollCount).toBe(2)
  })

  it('coalesces overlapping polls so an older response cannot regress the cursor', async () => {
    let releasePage: ((result: McpToolResult) => void) | undefined
    const session = fakeSession({
      poll_events: () =>
        new Promise<McpToolResult>((resolve) => {
          releasePage = resolve
        }),
    })
    const adapter = await adapterFor(session)
    const received: RawGameEvent[] = []
    adapter.subscribe((event) => received.push(event))

    const firstPoll = adapter.poll()
    const overlappingPoll = adapter.poll()
    expect(() => adapter.restoreEventCheckpoint({ cursor: 100, gap: false })).toThrow('during a poll')
    expect(session.calls.map((call) => call.args)).toEqual([{ cursor: null }])
    expect(releasePage).toBeDefined()
    releasePage?.({ isError: false, text: '', structured: { cursor: 1, events: [{ eventId: 'e1', type: 'chat', fields: {} }], hasMore: false } })
    await Promise.all([firstPoll, overlappingPoll])

    expect(session.calls).toHaveLength(1)
    expect(received.map((event) => event.eventId)).toEqual(['e1'])
  })
})
