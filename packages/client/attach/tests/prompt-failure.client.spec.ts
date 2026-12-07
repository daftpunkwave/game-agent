/**
 * Responsibilities: Verify attach prompt admission, state reconciliation, and idle exit ordering.
 * Contracts: Rejected prompts exit nonzero; accepted prompts wait for reliable state and durable follow delivery.
 * Constraints: Client test (`*.client.*`); the Host, follow stream, and interactions use their public composition seams.
 */
import { PassThrough } from 'node:stream'
import type { SessionQueuedItem, SessionRequestId, SessionState, SessionWireEvent } from '@game-agent/api-session-controller/types'
import { carrierFailure } from '@game-agent/api-remote-gateway/client'
import { RemoteError } from '@game-agent/typert-protocol'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  connectToHost: vi.fn(),
  followSession: vi.fn(),
  installInteractions: vi.fn(),
}))

vi.mock('../src/connect.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/connect.ts')>(),
  connectToHost: mocks.connectToHost,
}))
vi.mock('../src/follow.ts', () => ({ followSession: mocks.followSession }))
vi.mock('../src/interactions.ts', () => ({ installInteractions: mocks.installInteractions }))

import { parseAttachArgs, type AttachArgs } from '../src/args.ts'
import type { FollowHandlers } from '../src/follow.ts'
import { runAttach, type AttachIo } from '../src/index.ts'

function sessionState(cursor = 0, running = false, queue: readonly SessionQueuedItem[] = []): SessionState {
  return { cursor, active: true, running, queue, pendingInput: [] }
}

function queuedMessage(requestId: SessionRequestId): SessionQueuedItem {
  return { id: `message-${requestId}` as SessionQueuedItem['id'], placement: 'queued', rpcId: requestId, content: [] }
}

function prepareRun(
  prompt: (request: { readonly requestId: SessionRequestId }) => Promise<unknown>,
  state: (request: { readonly sessionId: string }, signal?: AbortSignal) => Promise<unknown> = async () => ({ ok: true, value: sessionState() }),
): {
  readonly args: AttachArgs
  readonly io: AttachIo
  readonly input: PassThrough
  readonly stdout: () => string
  readonly handlers: () => FollowHandlers
  readonly stop: () => void
} {
  let stdout = ''
  let stderr = ''
  let followHandlers: FollowHandlers | undefined
  const input = new PassThrough()
  const abort = new AbortController()
  const host = {
    ctx: { remote: { session: { prompt, state } } },
    connection: { state: { getSnapshot: () => 'connected', subscribe: () => () => undefined } },
    close: async () => undefined,
  }
  mocks.connectToHost.mockResolvedValue(host)
  mocks.followSession.mockImplementation((_ctx: unknown, _sessionId: unknown, handlers: FollowHandlers) => {
    followHandlers = handlers
    handlers.onAttached({ first: true, cursor: 0 })
    handlers.onSnapshot?.()
    return { done: new Promise<void>(() => undefined), stop: async () => undefined }
  })
  mocks.installInteractions.mockReturnValue({
    pending: () => [], view: () => undefined, answerApproval: () => false,
    answerQuestion: () => undefined, dispose: () => undefined,
  })
  const args = parseAttachArgs(['http://127.0.0.1:3080/?token=test', '--session', 'session-1', '--exit-on-idle', '--json'])
  if (args.help) throw new Error('expected attach arguments')
  const io: AttachIo = {
    stdin: input,
    stdout: { write: (chunk) => { stdout += chunk } },
    stderr: { write: (chunk) => { stderr += chunk } },
    env: {},
    interactive: false,
    signal: abort.signal,
  }
  return {
    args, io, input, stdout: () => stdout + stderr,
    handlers: () => {
      if (followHandlers === undefined) throw new Error('follow has not started')
      return followHandlers
    },
    stop: () => { abort.abort() },
  }
}

function finishTurn(run: ReturnType<typeof prepareRun>, requestId: SessionRequestId, reason = 'completed', afterSeq = 0): void {
  const turn = afterSeq / 3 + 1
  const events: SessionWireEvent[] = [
    { type: 'turn/start', seq: afterSeq + 1, time: 0, data: { turn } },
    {
      type: 'user/message', seq: afterSeq + 2, time: 0,
      data: { source: { kind: 'user', rpcId: requestId }, content: [{ type: 'text', text: 'accepted message' }] },
    },
    { type: 'turn/end', seq: afterSeq + 3, time: 0, data: { turn, reason: { kind: reason } } },
  ]
  for (const event of events) run.handlers().onEvent(event)
}

beforeEach(() => {
  mocks.connectToHost.mockReset()
  mocks.followSession.mockReset()
  mocks.installInteractions.mockReset()
})

describe('attach prompt admission failures', () => {
  it('exits nonzero when the Host rejects a prompt', async () => {
    const run = prepareRun(async () => ({ ok: false, error: { message: 'prompt rejected' } }))
    const task = runAttach(run.args, run.io)
    run.input.end('send this message\n')

    await expect(task).resolves.toBe(1)
    expect(run.stdout()).toContain('message not sent: prompt rejected')
  })

  it('reconciles a rejected prompt RPC and exits nonzero when it was not admitted', async () => {
    const run = prepareRun(async () => { throw new Error('prompt transport failed') })
    const task = runAttach(run.args, run.io)
    run.input.end('send this message\n')

    await expect(task).resolves.toBe(1)
    expect(run.stdout()).toContain('message submission not confirmed: prompt transport failed')
  })

  it('exits nonzero when a carrier failure is confirmed not to have admitted the prompt', async () => {
    const run = prepareRun(async () => carrierFailure('session/prompt', new Error('connection lost')))
    const task = runAttach(run.args, run.io)
    run.input.end('send this message\n')

    await expect(task).resolves.toBe(1)
  })

  it('retains confirmed admission failure even when a later waited-for turn completes', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    let submissions = 0
    const state = vi.fn(async () => ({ ok: true, value }))
    const prompt = vi.fn(async (request: { requestId: SessionRequestId }) => {
      submissions += 1
      if (submissions === 1) {
        return { ok: false, error: new RemoteError('gateway/bad-request', 'prompt rejected', {}) }
      }
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    })
    const run = prepareRun(prompt, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('rejected prompt\naccepted prompt\n')
      await vi.waitFor(() => { expect(prompt).toHaveBeenCalledTimes(2) })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(3)
      finishTurn(run, requestId)
      await expect(task).resolves.toBe(1)
      expect(run.stdout()).toContain('message not sent: prompt rejected')
      expect(run.stdout()).toContain('"kind":"completed"')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })
})

describe('attach pending-state reconciliation', () => {
  it.each([
    { label: 'returns a failure', fail: async () => ({ ok: false, error: { message: 'state unavailable' } }) },
    { label: 'rejects', fail: async () => { throw new Error('state unavailable') } },
  ])('keeps an accepted prompt pending and retries when the state read $label', async ({ fail }) => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn<() => Promise<unknown>>(async () => ({ ok: true, value }))
    const prompt = vi.fn(async (request: { requestId: SessionRequestId }) => {
      requestId = request.requestId
      value = sessionState(0, false, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    })
    const run = prepareRun(prompt, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(code => { settled = code; return code })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      state.mockImplementationOnce(fail)
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      expect(settled).toBeUndefined()
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) }, { timeout: 2_000 })
      expect(prompt).toHaveBeenCalledOnce()
      expect(settled).toBeUndefined()

      value = sessionState(3)
      finishTurn(run, requestId)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).toContain('"phase":"turn_end"')
      expect(run.stdout()).toContain('"kind":"completed"')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it.each([
    ['throw', 'echo-first'],
    ['throw', 'rpc-failure-first'],
    ['carrier-result', 'echo-first'],
    ['carrier-result', 'rpc-failure-first'],
  ] as const)('uses the confirmed turn outcome after an ambiguous prompt RPC: %s/%s', async (failure, order) => {
    const reply = Promise.withResolvers<unknown>()
    const loseReply = (): void => {
      const error = new Error('prompt reply lost')
      if (failure === 'throw') reply.reject(error)
      else reply.resolve(carrierFailure('session/prompt', error))
    }
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const prompt = vi.fn((request: { requestId: SessionRequestId }) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return reply.promise
    })
    const run = prepareRun(prompt, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(prompt).toHaveBeenCalledOnce() })
      if (order === 'echo-first') {
        value = sessionState(3)
        finishTurn(run, requestId)
        await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
        loseReply()
      } else {
        loseReply()
        await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
        value = sessionState(3)
        finishTurn(run, requestId)
      }
      await expect(task).resolves.toBe(0)
      expect(prompt).toHaveBeenCalledOnce()
      expect(run.stdout()).toContain('"kind":"completed"')
    } finally {
      reply.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
    }
  })

  it('rechecks a busy state at the final turn cursor until the Host becomes idle', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(code => { settled = code; return code })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(3, true)
      finishTurn(run, requestId)
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })
      expect(settled).toBeUndefined()

      value = sessionState(3)
      await vi.waitFor(() => { expect(settled).toBe(0) }, { timeout: 2_000 })
      await expect(task).resolves.toBe(0)
      expect(state).toHaveBeenCalledTimes(4)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('does not let non-waking context block exit after an unsuccessful turn', async () => {
    const parkedContext: SessionQueuedItem = {
      id: 'context-1' as SessionQueuedItem['id'], placement: 'context', content: [],
    }
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId), parkedContext])
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(code => { settled = code; return code })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(3, false, [parkedContext])
      finishTurn(run, requestId, 'error')
      await vi.waitFor(() => { expect(settled).toBe(1) })
      await expect(task).resolves.toBe(1)
      expect(run.stdout()).toContain('"kind":"error"')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('uses the last waited-for turn rather than aggregating earlier unsuccessful turns', async () => {
    const firstReply = Promise.withResolvers<unknown>()
    const requestIds: SessionRequestId[] = []
    let value = sessionState()
    const state = vi.fn(async () => ({ ok: true, value }))
    const prompt = vi.fn((request: { requestId: SessionRequestId }) => {
      requestIds.push(request.requestId)
      value = sessionState(requestIds.length === 1 ? 0 : 3, true, [queuedMessage(request.requestId)])
      return requestIds.length === 1 ? firstReply.promise : Promise.resolve({ ok: true, value: {} })
    })
    const run = prepareRun(prompt, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('first message\nsecond message\n')
      await vi.waitFor(() => { expect(prompt).toHaveBeenCalledOnce() })
      const first = requestIds[0]
      if (first === undefined) throw new Error('first prompt was not submitted')
      value = sessionState(3)
      finishTurn(run, first, 'error')
      firstReply.resolve({ ok: true, value: {} })
      await vi.waitFor(() => { expect(prompt).toHaveBeenCalledTimes(2) })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })
      const second = requestIds[1]
      if (second === undefined) throw new Error('second prompt was not submitted')
      value = sessionState(6)
      finishTurn(run, second, 'completed', 3)
      await expect(task).resolves.toBe(0)
      const endings = run.stdout().trim().split('\n')
        .map(line => JSON.parse(line) as Record<string, unknown>)
        .filter(event => event['phase'] === 'turn_end')
      expect(endings).toMatchObject([
        { turn: 1, reason: { kind: 'error' } },
        { turn: 2, reason: { kind: 'completed' } },
      ])
    } finally {
      firstReply.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
    }
  })

  it('clears reconciliation retries and aborts state reads when the client stops', async () => {
    vi.useFakeTimers()
    const state = vi.fn(async (_request: { sessionId: string }, _signal?: AbortSignal) => {
      throw new Error('state unavailable')
    })
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledOnce()
      expect(vi.getTimerCount()).toBe(1)
      expect(state.mock.calls[0]?.[1]?.aborted).toBe(false)

      run.stop()
      await expect(task).resolves.toBe(0)
      expect(state.mock.calls[0]?.[1]?.aborted).toBe(true)
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(state).toHaveBeenCalledOnce()
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('ignores a failed old-generation state read after a replacement snapshot', async () => {
    const stale = Promise.withResolvers<unknown>()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn<() => Promise<unknown>>(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, false, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      state.mockImplementationOnce(() => stale.promise)
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })

      run.handlers().onAttached({ first: false, cursor: 0 })
      run.handlers().onSnapshot?.()
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })
      stale.resolve({ ok: false, error: { message: 'stale state unavailable' } })
      await stale.promise
      await Promise.resolve()
      expect(run.stdout()).not.toContain('stale state unavailable')
      expect(state).toHaveBeenCalledTimes(3)

      value = sessionState(3)
      finishTurn(run, requestId)
      await expect(task).resolves.toBe(0)
    } finally {
      stale.resolve({ ok: true, value })
      run.stop()
      run.input.end()
      await task
    }
  })

  it('waits for follow delivery when state has already sampled a completed prompt', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(3)
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(code => { settled = code; return code })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      expect(settled).toBeUndefined()

      finishTurn(run, requestId)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).toContain('"text":"accepted message"')
      expect(run.stdout()).toContain('"phase":"turn_end"')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('fails an absent prompt only after follow covers the state cursor', async () => {
    let value = sessionState()
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async () => {
      value = sessionState(1)
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(code => { settled = code; return code })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('removed message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      expect(settled).toBeUndefined()

      run.handlers().onEvent({ type: 'agent/inbox/spliced', seq: 1, time: 0, data: {} })
      await expect(task).resolves.toBe(1)
      expect(state).toHaveBeenCalledTimes(3)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it.each(['queued', 'steering'] as const)('refreshes cached foreign %s prompts after this client has no unclaimed prompts', async (placement) => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const foreignMessage: SessionQueuedItem = { ...queuedMessage('other-client' as SessionRequestId), placement }
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId), foreignMessage])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(3, false, [foreignMessage])
      finishTurn(run, requestId, 'error')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })

      value = sessionState(4)
      run.handlers().onEvent({ type: 'agent/inbox/spliced', seq: 4, time: 0, data: {} })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(4) })
      await expect(task).resolves.toBe(1)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })
})
