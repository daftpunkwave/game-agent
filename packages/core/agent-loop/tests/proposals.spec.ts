/** Proposal turns share a host while keeping observations and actions local to each decision. */
import { describe, expect, it, onTestFinished } from 'vitest'
import { ProposalHost, type ProposalInput, type ProposalSession } from '@game-agent/agent-loop/proposals'
import { SessionLogOffset, SessionSeq } from '@game-agent/session'

function decision(user: string, action: string, maxOutputTokens: number) {
  return { user, maxOutputTokens, tools: [{ name: action, description: action, parameters: { type: 'object' } }] }
}

function reply(request: ProposalInput) {
  return { text: request.user, calls: [{ name: request.tools[0]!.name, arguments: '{}' }] }
}

function expectTurns(session: ProposalSession, names: string[]) {
  const events = session.agent.session.snapshotEvents()
  const calls = events.filter(event => event.type === 'tool/call')
  const results = events.filter(event => event.type === 'tool/result')
  expect(calls.map(event => event.data.name)).toEqual(names)
  const ids = calls.map(event => event.data.callId)
  expect(new Set(ids).size).toBe(names.length)
  expect(results.map(event => event.data.message.toolCallId)).toEqual(ids)
  expect(events.filter(event => event.type === 'assistant/message').map(event => event.data.turn))
    .toEqual(names.map((_, index) => index + 1))
  expect(events.filter(event => event.type === 'turn/end').map(event => event.data.reason.kind))
    .toEqual(names.map(() => 'completed'))
}

describe('proposal sessions', () => {
  it('keeps fixed instructions and only complete recent turns on one live Agent', async () => {
    const host = new ProposalHost()
    onTestFinished(() => host.dispose())
    const requests: ProposalInput[] = []
    const system = 'Follow the current request.'
    const client = await host.open('long-running', {
      name: 'provider', system,
      async complete(request) {
        requests.push(request)
        return reply(request)
      },
    }, 2)
    onTestFinished(() => client.dispose())
    const { agent } = client
    const { session } = agent
    const { surface } = session
    const signal = new AbortController().signal
    const first = decision('expired observation', 'expired-tool', 80)
    const second = decision('second observation', 'second', 80)
    const third = decision('third observation', 'second', 80)
    const fourth = decision('fourth observation', 'fourth', 80)
    expect((await client.propose(first, signal)).turn).toBe(1)
    const old = session.snapshotEvents()
    const cut = session.seq
    expect((await client.propose(second, signal)).turn).toBe(2)
    const next = session.seq
    expect((await client.propose(third, signal)).turn).toBe(3)
    expect(session.snapshotEvents()[0]?.seq).toBe(cut)
    expect(session.snapshotEvents(SessionLogOffset(0), cut)).toEqual([])
    expect(session.snapshotEvents(SessionLogOffset(0), SessionLogOffset(cut + 1))).toEqual([session.eventAt(SessionSeq(cut))])
    expect(session.eventAt(SessionSeq(cut - 1))).toBeUndefined()
    expect(old.at(-1)?.seq).toBe(cut - 1)
    expect(JSON.stringify([session.snapshotEvents(), session.deriveMessages(), session.toolHistory()])).not.toContain('expired-tool')
    expect(session.deriveMessages().map(message => message.role).filter(role => role === 'system')).toEqual(['system'])
    expect((await client.propose(fourth, signal)).turn).toBe(4)
    expect(client.agent).toBe(agent)
    expect(agent.session).toBe(session)
    expect(session.surface).toBe(surface)
    expect(requests).toEqual([first, second, third, fourth].map(input => ({ system, ...input })))
    const events = session.snapshotEvents()
    expect(events.map(event => event.seq)).toEqual(Array.from({ length: session.seq - next }, (_, i) => next + i))
    expect(events.filter(event => event.type === 'turn/start').map(event => event.data.turn)).toEqual([3, 4])
    expect(events.filter(event => event.type === 'turn/end').map(event => event.data.turn)).toEqual([3, 4])
    expect(events.filter(event => event.type === 'request/header')).toHaveLength(2)
    const calls = events.filter(event => event.type === 'tool/call')
    expect(calls.map(event => event.data.name)).toEqual(['second', 'fourth'])
    const results = events.filter(event => event.type === 'tool/result')
    expect(results.map(event => event.data.message.toolCallId)).toEqual(calls.map(event => event.data.callId))
    expect(results.map(event => event.sourceEventSeqs)).toEqual(calls.map(call => [call.seq]))
    for (const event of events) {
      for (const seq of event.sourceEventSeqs ?? []) expect(session.eventAt(seq)).toBeDefined()
      if (event.type === 'developer/message' && event.data.headerSeq !== undefined) {
        expect(session.eventAt(event.data.headerSeq)?.type).toBe('request/header')
      }
    }
    expect(session.surface.nodes.every(seq => session.eventAt(seq) !== undefined)).toBe(true)
    expect(session.toolHistory().tools.map(tool => tool.name)).toEqual(['fourth'])
    const retained = JSON.stringify([events, session.deriveMessages(), session.toolHistory(), session.requestHeader()])
    expect(retained).not.toContain(first.user)
    expect(retained).not.toContain(second.user)
    expect(retained).toContain(third.user)
    expect(retained).toContain(fourth.user)
    expect(() => agent.ctx.sessions.fork(session)).toThrow('turn window')
  })

  it('retires failed and cancelled turns without losing the next decision or system instructions', async () => {
    const host = new ProposalHost()
    onTestFinished(() => host.dispose())
    const entered = Promise.withResolvers<void>()
    const client = await host.open('interrupted', {
      name: 'provider', system: 'Fixed instructions.',
      async complete(request, signal) {
        expect(request.system).toBe('Fixed instructions.')
        if (request.user === 'fail') throw new Error('provider rejected the request')
        if (request.user === 'abort') {
          entered.resolve()
          await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
          signal.throwIfAborted()
        }
        return reply(request)
      },
    }, 1)
    onTestFinished(() => client.dispose())
    const { session } = client.agent
    const signal = new AbortController().signal
    const endings = () => session.snapshotEvents().filter(event => event.type === 'turn/end').map(event => event.data.reason.kind)
    await client.propose(decision('initial', 'observe', 80), signal)
    await expect(client.propose(decision('fail', 'observe', 80), signal)).rejects.toThrow('provider rejected')
    expect(endings()).toEqual(['error'])
    const cancel = new AbortController()
    const pending = client.propose(decision('abort', 'observe', 80), cancel.signal)
    await Promise.race([entered.promise, pending])
    cancel.abort(new Error('deadline'))
    await expect(pending).rejects.toThrow('deadline')
    await client.agent.whenIdle()
    expect(endings()).toEqual(['aborted'])
    const recovered = await client.propose(decision('recovered', 'observe', 80), signal)
    expect(recovered).toMatchObject({ turn: 4, text: 'recovered' })
    expect(endings()).toEqual(['completed'])
    expect(session.deriveMessages().map(message => message.role)).toEqual(['system', 'user', 'assistant', 'tool'])
    const stop = client.agent.ctx.on('agent/pre-step', async () => { throw new Error('before model') })
    try {
      await expect(client.propose(decision('not admitted', 'observe', 80), signal)).rejects.toThrow('before model')
    } finally {
      stop()
    }
    expect(endings()).toEqual(['error'])
    expect(session.deriveMessages().map(message => message.role)).toEqual(['system'])
    expect((await client.propose(decision('retry', 'observe', 80), signal)).turn).toBe(6)
  })

  it('requires a positive safe integer for turn retention', async () => {
    const host = new ProposalHost()
    onTestFinished(() => host.dispose())
    for (const limit of [0, -1, 1.25, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(host.open('invalid', undefined, limit)).rejects.toThrow('retainedTurns')
    }
  })

  it('isolates providers, instructions and tools across agents and forwards only the current observation', async () => {
    const host = new ProposalHost()
    onTestFinished(() => host.dispose())
    const open = async (id: string, system: string) => {
      const requests: ProposalInput[] = []
      const session = await host.open(id, {
        name: 'shared-model', system,
        async complete(request) {
          requests.push(request)
          return reply(request)
        },
      })
      onTestFinished(() => session.dispose())
      return { session, requests }
    }
    const farmer = await open('farmer', 'Grow crops.')
    const guard = await open('guard', 'Protect the gate.')
    const signal = new AbortController().signal
    const sow = decision('Field is empty.', 'sow', 80)
    const defend = decision('Raid incoming.', 'shield', 90)
    const reap = decision('Crops are ripe.', 'harvest', 120)
    await Promise.all([farmer.session.propose(sow, signal), guard.session.propose(defend, signal)])
    await farmer.session.propose(reap, signal)

    expect(farmer.requests).toEqual([{ system: 'Grow crops.', ...sow }, { system: 'Grow crops.', ...reap }])
    expect(guard.requests).toEqual([{ system: 'Protect the gate.', ...defend }])
    expectTurns(farmer.session, ['sow', 'harvest'])
    expectTurns(guard.session, ['shield'])
  })

  it('serializes overlapping proposals without swapping their request limits, tools or replies', async () => {
    const host = new ProposalHost()
    onTestFinished(() => host.dispose())
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const requests: ProposalInput[] = []
    const session = await host.open('trader', {
      name: 'market', system: 'Trade goods.',
      async complete(request) {
        requests.push(request)
        if (requests.length === 1) {
          entered.resolve()
          await release.promise
        }
        return reply(request)
      },
    })
    onTestFinished(() => session.dispose())
    const signal = new AbortController().signal
    const buy = decision('Low stock.', 'buy', 50)
    const sell = decision('High stock.', 'sell', 100)
    const first = session.propose(buy, signal)
    const timeout = new AbortController()
    const expired = session.propose(decision('Stale stock.', 'discard', 30), timeout.signal)
    const second = session.propose(sell, signal)
    try {
      await Promise.race([entered.promise, first])
      timeout.abort(new Error('queue deadline reached'))
      await expect(expired).rejects.toThrow('queue deadline reached')
      expect(requests).toEqual([{ system: 'Trade goods.', ...buy }])
    } finally {
      release.resolve()
    }
    expect(await Promise.all([first, second])).toMatchObject([
      { text: buy.user, calls: [{ name: 'buy', arguments: '{}' }] },
      { text: sell.user, calls: [{ name: 'sell', arguments: '{}' }] },
    ])
    expect(requests).toEqual([{ system: 'Trade goods.', ...buy }, { system: 'Trade goods.', ...sell }])
    expectTurns(session, ['buy', 'sell'])
  })
})
