/**
 * Responsibilities: Verify attach prompt admission, state reconciliation, and idle exit ordering.
 * Contracts: Rejected prompts exit nonzero; accepted prompts wait for reliable state and durable follow delivery.
 * Constraints: Client test (`*.client.*`); the Host, follow stream, and interactions use their public composition seams.
 */
import { PassThrough } from 'node:stream'
import type { SessionQueuedItem, SessionRequestId, SessionState, SessionWireEvent } from '@game-agent/api-session-controller/types'
import { cancelledFailure, carrierFailure } from '@game-agent/api-remote-gateway/client'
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
  prompt: (request: { readonly requestId: SessionRequestId }, signal?: AbortSignal) => Promise<unknown>,
  state: (request: { readonly sessionId: string }, signal?: AbortSignal) => Promise<unknown> = async () => ({ ok: true, value: sessionState() }),
  cancel: (request: { readonly sessionId: string }) => Promise<unknown> = async () => ({ ok: true, value: {} }),
  initialSnapshot = true,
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
    ctx: { remote: { session: { prompt, state, cancel } } },
    connection: { state: { getSnapshot: () => 'connected', subscribe: () => () => undefined } },
    close: async () => undefined,
  }
  mocks.connectToHost.mockResolvedValue(host)
  mocks.followSession.mockImplementation((_ctx: unknown, _sessionId: unknown, handlers: FollowHandlers) => {
    followHandlers = handlers
    if (initialSnapshot) {
      handlers.onAttached({ first: true, cursor: 0 })
      handlers.onSnapshot?.()
    }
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

  it('exits nonzero when reconciliation finds a carrier-failed prompt absent', async () => {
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

  it('can observe the next completed Session turn without submitting a local prompt', async () => {
    let value = sessionState()
    const prompt = vi.fn(async () => ({ ok: true, value: {} }))
    const run = prepareRun(prompt, async () => ({ ok: true, value }))
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(mocks.followSession).toHaveBeenCalledOnce() })
      value = sessionState(3)
      finishTurn(run, 'another-client' as SessionRequestId)
      await expect(task).resolves.toBe(0)
      expect(prompt).not.toHaveBeenCalled()
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('keeps a claimed prompt pending while the Host is running before its durable echo', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true)
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(result => { settled = result; return result })
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      expect(settled).toBeUndefined()
      value = sessionState(3)
      finishTurn(run, requestId)
      await expect(task).resolves.toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('reports unconfirmed completion nonzero after an unrecoverable follow gap', async () => {
    let value = sessionState()
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      value = sessionState(0, true, [queuedMessage(request.requestId)])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(2_001)
      run.handlers().onGap(0, 2_000)
      run.handlers().onAttached({ first: false, cursor: 2_001 })
      run.handlers().onEvent({ type: 'turn/end', seq: 2_001, time: 0, data: { turn: 1, reason: { kind: 'completed' } } })
      run.handlers().onSnapshot?.()
      await expect(task).resolves.toBe(1)
      expect(run.stdout()).toContain('"phase":"gap"')
      expect(run.stdout()).toContain('"kind":"completed"')
      expect(run.stdout()).not.toContain('message not sent')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('still completes a queued local prompt when an earlier unrelated history range was gapped', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      value = sessionState(2_001, true, [queuedMessage(requestId)])
      run.handlers().onGap(0, 2_000)
      run.handlers().onAttached({ first: false, cursor: 2_001 })
      run.handlers().onSnapshot?.()
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })
      value = sessionState(2_004)
      const events: SessionWireEvent[] = [
        { type: 'turn/start', seq: 2_002, time: 0, data: { turn: 2 } },
        { type: 'user/message', seq: 2_003, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } },
        { type: 'turn/end', seq: 2_004, time: 0, data: { turn: 2, reason: { kind: 'completed' } } },
      ]
      for (const event of events) run.handlers().onEvent(event)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).toContain('"phase":"gap"')
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('confirms post-turn idle even when the last cached queue was already empty', async () => {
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
      const events: SessionWireEvent[] = [
        { type: 'turn/start', seq: 1, time: 0, data: { turn: 1 } },
        { type: 'user/message', seq: 2, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } },
      ]
      for (const event of events) run.handlers().onEvent(event)
      value = sessionState(2, true)
      run.handlers().onAttached({ first: false, cursor: 2 })
      run.handlers().onSnapshot?.()
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })

      value = sessionState(3, true)
      run.handlers().onEvent({ type: 'turn/end', seq: 3, time: 0, data: { turn: 1, reason: { kind: 'completed' } } })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(4) })
      expect(settled).toBeUndefined()
      value = sessionState(3)
      await vi.waitFor(() => { expect(settled).toBe(0) }, { timeout: 2_000 })
      await expect(task).resolves.toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it('observes foreign queue insertions even when the cached count and local request set are empty', async () => {
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const foreign = queuedMessage('foreign-prompt' as SessionRequestId)
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.waitFor(() => { expect(state).toHaveBeenCalledOnce() })
      run.input.write('send this message\n')
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(2) })
      run.handlers().onEvent({ type: 'turn/start', seq: 1, time: 0, data: { turn: 1 } })
      run.handlers().onEvent({ type: 'user/message', seq: 2, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
      value = sessionState(2, true)
      run.handlers().onAttached({ first: false, cursor: 2 })
      run.handlers().onSnapshot?.()
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })

      value = sessionState(3, true, [foreign])
      run.handlers().onEvent({ type: 'agent/inbox/spliced', seq: 3, time: 0, data: {} })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(4) })
      value = sessionState(4, false, [foreign])
      run.handlers().onEvent({ type: 'turn/end', seq: 4, time: 0, data: { turn: 1, reason: { kind: 'error' } } })
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(5) })
      value = sessionState(5)
      run.handlers().onEvent({ type: 'agent/inbox/spliced', seq: 5, time: 0, data: {} })
      await expect(task).resolves.toBe(1)
      expect(state).toHaveBeenCalledTimes(6)
    } finally {
      run.stop()
      run.input.end()
      await task
    }
  })

  it.each([
    { code: 'session/not-found', exitCode: 4 },
    { code: 'gateway/bad-request', exitCode: 1 },
    { code: 'gateway/arguments-invalid', exitCode: 1 },
    { code: 'gateway/input-invalid', exitCode: 1 },
  ])('terminates a non-retryable state failure: $code', async ({ code, exitCode }) => {
    vi.useFakeTimers()
    const state = vi.fn(async () => ({ ok: false, error: { code, message: 'state refused' } }))
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledOnce()
      expect(settled).toBe(exitCode)
      await expect(task).resolves.toBe(exitCode)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('terminates a thrown Remote state rejection without scheduling retries', async () => {
    vi.useFakeTimers()
    const state = vi.fn(async () => { throw new RemoteError('gateway/bad-request', 'state refused', {}) })
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(1)
      expect(state).toHaveBeenCalledOnce()
      expect(run.stdout()).toContain('could not confirm pending messages: state refused')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('ignores a returned cancellation from an in-flight state read after detach', async () => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const state = vi.fn((_request: { sessionId: string }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/state', new Error('attach detached')))
      }, { once: true })
      return pending.promise
    })
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledOnce()
      run.stop()
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).not.toContain('could not confirm pending messages')
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(10_000)
      expect(state).toHaveBeenCalledOnce()
    } finally {
      pending.resolve({ ok: true, value: sessionState() })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('gives a replacement snapshot read its own full deadline after retirement', async () => {
    vi.useFakeTimers()
    const retired = Promise.withResolvers<unknown>()
    const fresh = Promise.withResolvers<unknown>()
    let value = sessionState()
    const state = vi.fn<(request: { sessionId: string }, signal?: AbortSignal) => Promise<unknown>>(async () => ({ ok: true, value }))
      .mockImplementationOnce((_request, signal) => {
        signal?.addEventListener('abort', () => {
          retired.resolve(cancelledFailure('session/state', new Error('snapshot replaced')))
        }, { once: true })
        return retired.promise
      })
      .mockImplementationOnce(() => fresh.promise)
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(900)
      run.handlers().onAttached({ first: false, cursor: 0 })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledTimes(2)
      await vi.advanceTimersByTimeAsync(150)
      expect(settled).toBeUndefined()
      fresh.resolve({ ok: true, value })
      await vi.advanceTimersByTimeAsync(0)
      value = sessionState(3)
      finishTurn(run, 'another-client' as SessionRequestId)
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).not.toContain('within 1 s')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      retired.resolve({ ok: true, value })
      fresh.resolve({ ok: true, value })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each([true, false])('uses a numbered step start to match a claimed turn end after a gap: %s', async (matchingEnd) => {
    vi.useFakeTimers()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, async () => ({ ok: true, value }))
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('local work\n')
      await vi.advanceTimersByTimeAsync(0)
      value = sessionState(2_002, true)
      run.handlers().onGap(0, 2_001)
      run.handlers().onAttached({ first: false, cursor: 2_002 })
      run.handlers().onEvent({ type: 'step/start', seq: 2_001, time: 0, data: { turn: 2, step: 1 } })
      run.handlers().onEvent({ type: 'user/message', seq: 2_002, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      value = sessionState(4_001)
      run.handlers().onGap(2_002, 4_001)
      run.handlers().onAttached({ first: false, cursor: 4_001 })
      run.handlers().onEvent({ type: 'turn/end', seq: 4_001, time: 0, data: { turn: matchingEnd ? 2 : 3, reason: { kind: 'completed' } } })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(matchingEnd ? 0 : 1)
      if (matchingEnd) expect(run.stdout()).not.toContain('could not confirm submitted turn completion')
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each(['prompt', 'cancel'] as const)('starts earlier same-chunk %s input before detaching', async (inputKind) => {
    vi.useFakeTimers()
    const prompt = vi.fn(async () => ({ ok: true, value: {} }))
    const cancel = vi.fn(async () => ({ ok: true, value: {} }))
    const run = prepareRun(prompt, async () => ({ ok: true, value: sessionState() }), cancel)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.end(inputKind === 'prompt' ? 'send this\n/detach\n' : '/cancel\n/detach\n')
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      if (inputKind === 'prompt') expect(prompt).toHaveBeenCalledOnce()
      else expect(cancel).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-1' })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      await task
      vi.useRealTimers()
    }
  })

  it('drains multiple earlier same-chunk messages in order before detaching', async () => {
    vi.useFakeTimers()
    const messages: string[] = []
    const prompt = vi.fn(async (request: { requestId: SessionRequestId; content?: readonly { text?: string }[] }) => {
      messages.push(request.content?.[0]?.text ?? '')
      return { ok: true, value: {} }
    })
    const run = prepareRun(prompt)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.end('first\nsecond\n/detach\n')
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      expect(messages).toEqual(['first', 'second'])
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      await task
      vi.useRealTimers()
    }
  })

  it.each(['prompt', 'cancel'] as const)('bounds earlier same-chunk %s input when detach cannot drain it', async (inputKind) => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const prompt = vi.fn((_request: { requestId: SessionRequestId }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/prompt', new Error('detach grace expired')))
      }, { once: true })
      return pending.promise
    })
    const cancel = vi.fn((_request: { sessionId: string }) => pending.promise)
    const run = prepareRun(prompt, async () => ({ ok: true, value: sessionState() }), cancel)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.end(inputKind === 'prompt' ? 'send this\n/detach\n' : '/cancel\n/detach\n')
      await vi.advanceTimersByTimeAsync(999)
      expect(settled).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toBe(1)
      await expect(task).resolves.toBe(1)
      expect(run.stdout()).toContain('detach timed out')
      if (inputKind === 'prompt') expect(prompt).toHaveBeenCalledOnce()
      else expect(cancel).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-1' })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value: {} })
      run.stop()
      await task
      vi.useRealTimers()
    }
  })

  it('reports queued input discarded by an immediate detach during a running RPC', async () => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const prompt = vi.fn((_request: { requestId: SessionRequestId }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/prompt', new Error('detached')))
      }, { once: true })
      return pending.promise
    })
    const run = prepareRun(prompt)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('started\nqueued\n')
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('/detach\n')
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(1)
      expect(prompt).toHaveBeenCalledOnce()
      expect(run.stdout()).toContain('earlier input line')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each(['prompt', 'cancel'] as const)('ignores queued whitespace when detaching a running %s RPC', async (inputKind) => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const prompt = vi.fn((_request: { requestId: SessionRequestId }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/prompt', new Error('detached')))
      }, { once: true })
      return pending.promise
    })
    const cancel = vi.fn((_request: { sessionId: string }) => pending.promise)
    const run = prepareRun(prompt, async () => ({ ok: true, value: sessionState() }), cancel)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write(inputKind === 'prompt' ? 'started\n' : '/cancel\n')
      await vi.advanceTimersByTimeAsync(0)
      run.input.write(' \t\n/detach\n')
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).not.toContain('earlier input line')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each([
    { matchingEnd: true, gapBeforeStep: false, stepEndOnly: false, exitCode: 0 },
    { matchingEnd: false, gapBeforeStep: false, stepEndOnly: false, exitCode: 1 },
    { matchingEnd: true, gapBeforeStep: true, stepEndOnly: false, exitCode: 1 },
    { matchingEnd: true, gapBeforeStep: false, stepEndOnly: true, exitCode: 0 },
  ])('promotes a continuously identified claim without crossing a prior gap: $matchingEnd/$gapBeforeStep/$stepEndOnly', async ({ matchingEnd, gapBeforeStep, stepEndOnly, exitCode }) => {
    vi.useFakeTimers()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const prompt = vi.fn(async (request: { requestId: SessionRequestId }) => {
      requestId = request.requestId
      return { ok: true, value: {} }
    })
    const run = prepareRun(prompt, async () => ({ ok: true, value }), async () => ({ ok: true, value: {} }), false)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('/steer local work before the opening snapshot\n')
      await vi.advanceTimersByTimeAsync(0)
      expect(prompt).toHaveBeenCalledOnce()
      const cursor = gapBeforeStep ? 145 : stepEndOnly ? 149 : 200
      value = sessionState(cursor, true)
      run.handlers().onAttached({ first: true, cursor })
      // The message-aligned suffix retains twenty append messages but crops the opening turn/step.
      for (let seq = 100; seq <= cursor; seq += 1) {
        let event: SessionWireEvent = { type: 'agent/inbox/spliced', seq, time: 0, data: {} }
        if (seq === 100) {
          event = { type: 'user/message', seq, time: 0, surfaceOp: 'append', data: { source: { kind: 'user', rpcId: requestId }, content: [] } }
        } else if (seq >= 101 && seq <= 118) {
          event = { type: 'user/message', seq, time: 0, surfaceOp: 'append', data: { source: { kind: 'user', rpcId: `foreign-${String(seq)}` }, content: [] } }
        } else if (seq === 145) {
          event = { type: 'assistant/message', seq, time: 0, surfaceOp: 'append', data: { message: { role: 'assistant', content: [] } } }
        } else if (seq === 149) {
          event = { type: 'step/end', seq, time: 0, data: { turn: 2, step: 1 } }
        } else if (seq === 150) {
          event = { type: 'step/start', seq, time: 0, data: { turn: 2, step: 2 } }
        }
        run.handlers().onEvent(event)
      }
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      let lastCursor = cursor
      if (gapBeforeStep) {
        value = sessionState(1_000, true)
        run.handlers().onGap(cursor, 1_000)
        run.handlers().onAttached({ first: false, cursor: 1_000 })
        run.handlers().onEvent({ type: 'step/start', seq: 1_000, time: 0, data: { turn: 2, step: 3 } })
        run.handlers().onSnapshot?.()
        await vi.advanceTimersByTimeAsync(0)
        lastCursor = 1_000
      }
      value = sessionState(3_001)
      run.handlers().onGap(lastCursor, 3_001)
      run.handlers().onAttached({ first: false, cursor: 3_001 })
      run.handlers().onEvent({ type: 'turn/end', seq: 3_001, time: 0, data: { turn: matchingEnd ? 2 : 3, reason: { kind: 'completed' } } })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(exitCode)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('expires the first post-turn state read even without a preceding failure', async () => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn<(request: { sessionId: string }, signal?: AbortSignal) => Promise<unknown>>(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('send this message\n')
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledTimes(2)
      state.mockImplementationOnce((_request, signal) => {
        signal?.addEventListener('abort', () => {
          pending.resolve(cancelledFailure('session/state', new Error('read deadline expired')))
        }, { once: true })
        return pending.promise
      })
      value = sessionState(3)
      finishTurn(run, requestId)
      await vi.advanceTimersByTimeAsync(999)
      expect(settled).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toBe(1)
      await expect(task).resolves.toBe(1)
      expect(state).toHaveBeenCalledTimes(3)
      expect(state.mock.calls[2]?.[1]?.aborted).toBe(true)
      expect(run.stdout()).toContain('within 1 s')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each(['prompt', 'cancel'] as const)('honors /detach while a %s RPC is still pending', async (inputKind) => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const prompt = vi.fn((_request: { requestId: SessionRequestId }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/prompt', new Error('detached')))
      }, { once: true })
      return pending.promise
    })
    const cancel = vi.fn((_request: { sessionId: string }) => pending.promise)
    const run = prepareRun(prompt, async () => ({ ok: true, value: sessionState() }), cancel)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write(inputKind === 'prompt' ? 'message in flight\n' : '/cancel\n')
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('/detach\n')
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBe(0)
      await expect(task).resolves.toBe(0)
      if (inputKind === 'prompt') expect(prompt.mock.calls[0]?.[1]?.aborted).toBe(true)
      else expect(cancel).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-1' })
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('coalesces a burst of inbox splices into one follow-up state read', async () => {
    vi.useFakeTimers()
    const first = Promise.withResolvers<unknown>()
    let value = sessionState()
    let active = 0
    let maximumActive = 0
    let reads = 0
    const state = vi.fn<() => Promise<unknown>>(() => {
      reads += 1
      active += 1
      maximumActive = Math.max(maximumActive, active)
      const result = reads === 1 ? first.promise : Promise.resolve({ ok: true, value })
      return result.finally(() => { active -= 1 })
    })
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      for (let seq = 1; seq <= 3; seq += 1) {
        value = sessionState(seq)
        run.handlers().onEvent({ type: 'agent/inbox/spliced', seq, time: 0, data: {} })
      }
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledOnce()
      expect(maximumActive).toBe(1)
      first.resolve({ ok: true, value: sessionState() })
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledTimes(2)
      expect(maximumActive).toBe(1)
      expect(active).toBe(0)
      run.stop()
      await expect(task).resolves.toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      first.resolve({ ok: true, value })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('does not apply an old empty state when prompt admission requests another refresh', async () => {
    vi.useFakeTimers()
    const first = Promise.withResolvers<unknown>()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn<() => Promise<unknown>>(async () => ({ ok: true, value }))
      .mockImplementationOnce(() => first.promise)
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('send this message\n')
      await vi.advanceTimersByTimeAsync(0)
      first.resolve({ ok: true, value: sessionState() })
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBeUndefined()
      expect(state).toHaveBeenCalledTimes(2)
      value = sessionState(3)
      finishTurn(run, requestId)
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
    } finally {
      first.resolve({ ok: true, value })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each([false, true])('confirms claimed local work across a follow gap only if its end is delivered: %s', async (replayEnd) => {
    vi.useFakeTimers()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const state = vi.fn(async () => ({ ok: true, value }))
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, state)
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('local work\n')
      await vi.advanceTimersByTimeAsync(0)
      run.handlers().onEvent({ type: 'turn/start', seq: 1, time: 0, data: { turn: 1 } })
      run.handlers().onEvent({ type: 'user/message', seq: 2, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
      const foreignStart = replayEnd ? 2_002 : 2_001
      const cursor = foreignStart + 2
      value = sessionState(cursor)
      run.handlers().onGap(2, 2_000)
      run.handlers().onAttached({ first: false, cursor })
      if (replayEnd) {
        run.handlers().onEvent({ type: 'turn/end', seq: 2_001, time: 0, data: { turn: 1, reason: { kind: 'completed' } } })
      }
      run.handlers().onEvent({ type: 'turn/start', seq: foreignStart, time: 0, data: { turn: 2 } })
      run.handlers().onEvent({ type: 'user/message', seq: foreignStart + 1, time: 0, data: { source: { kind: 'user', rpcId: 'foreign' }, content: [] } })
      run.handlers().onEvent({ type: 'turn/end', seq: cursor, time: 0, data: { turn: 2, reason: { kind: 'completed' } } })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(replayEnd ? 0 : 1)
      expect(run.stdout()).toContain('"phase":"gap"')
      if (replayEnd) expect(run.stdout()).not.toContain('could not confirm submitted turn completion')
      else expect(run.stdout()).toContain('could not confirm submitted turn completion')
      expect(run.stdout()).not.toContain('message not sent')
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each(['turn/start', 'step/start'] as const)('folds missing claimed turns at later %s boundaries while the Host stays running', async (boundary) => {
    vi.useFakeTimers()
    let value = sessionState()
    const requestIds: SessionRequestId[] = []
    const run = prepareRun(async (request) => {
      requestIds.push(request.requestId)
      value = sessionState(value.cursor, true, [queuedMessage(request.requestId)])
      return { ok: true, value: {} }
    }, async () => ({ ok: true, value }))
    const task = runAttach(run.args, run.io)
    const failures = (): string[] => run.stdout().trim().split('\n')
      .filter(line => line.includes('could not confirm submitted turn completion'))
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('first local turn\n')
      await vi.advanceTimersByTimeAsync(0)
      const first = requestIds[0]
      if (first === undefined) throw new Error('first prompt was not submitted')
      run.handlers().onEvent({ type: 'turn/start', seq: 1, time: 0, data: { turn: 1 } })
      run.handlers().onEvent({ type: 'user/message', seq: 2, time: 0, data: { source: { kind: 'user', rpcId: first }, content: [] } })
      let previousCursor = 2
      for (const turn of [2, 3]) {
        value = sessionState(previousCursor, true)
        run.input.write(`local turn ${String(turn)}\n`)
        await vi.advanceTimersByTimeAsync(0)
        const requestId = requestIds.at(-1)
        if (requestId === undefined) throw new Error('next prompt was not submitted')
        const start = (turn - 1) * 2_000 + 1
        value = sessionState(start + 1, true)
        run.handlers().onGap(previousCursor, start)
        run.handlers().onAttached({ first: false, cursor: start + 1 })
        run.handlers().onEvent({ type: boundary, seq: start, time: 0, data: boundary === 'step/start' ? { turn, step: 1 } : { turn } })
        run.handlers().onEvent({ type: 'user/message', seq: start + 1, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
        run.handlers().onSnapshot?.()
        await vi.advanceTimersByTimeAsync(0)
        expect(failures()).toHaveLength(1)
        previousCursor = start + 1
      }
      value = sessionState(4_003)
      run.handlers().onEvent({ type: 'turn/end', seq: 4_003, time: 0, data: { turn: 3, reason: { kind: 'completed' } } })
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(1)
      expect(failures()).toHaveLength(1)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('does not reuse a pre-gap foreign turn identity for a newly delivered local claim', async () => {
    vi.useFakeTimers()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(1, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, async () => ({ ok: true, value }))
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.handlers().onEvent({ type: 'turn/start', seq: 1, time: 0, data: { turn: 1 } })
      run.input.write('queued local work\n')
      await vi.advanceTimersByTimeAsync(0)
      value = sessionState(2_002)
      run.handlers().onGap(1, 2_000)
      run.handlers().onAttached({ first: false, cursor: 2_002 })
      run.handlers().onEvent({ type: 'user/message', seq: 2_001, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
      run.handlers().onEvent({ type: 'turn/end', seq: 2_002, time: 0, data: { turn: 2, reason: { kind: 'completed' } } })
      run.handlers().onSnapshot?.()
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).not.toContain('could not confirm submitted turn completion')
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each([false, true])('preserves claims without a delivered turn identity across a later gap: %s', async (gapAfterEcho) => {
    vi.useFakeTimers()
    let value = sessionState()
    let requestId = '' as SessionRequestId
    const run = prepareRun(async (request) => {
      requestId = request.requestId
      value = sessionState(0, true, [queuedMessage(requestId)])
      return { ok: true, value: {} }
    }, async () => ({ ok: true, value }))
    const task = runAttach(run.args, run.io)
    try {
      await vi.advanceTimersByTimeAsync(0)
      run.input.write('local work\n')
      await vi.advanceTimersByTimeAsync(0)
      run.handlers().onEvent({ type: 'user/message', seq: 1, time: 0, data: { source: { kind: 'user', rpcId: requestId }, content: [] } })
      if (gapAfterEcho) {
        value = sessionState(2_003)
        run.handlers().onGap(1, 2_000)
        run.handlers().onAttached({ first: false, cursor: 2_003 })
        run.handlers().onEvent({ type: 'turn/start', seq: 2_001, time: 0, data: { turn: 2 } })
        run.handlers().onEvent({ type: 'user/message', seq: 2_002, time: 0, data: { source: { kind: 'user', rpcId: 'foreign' }, content: [] } })
        run.handlers().onEvent({ type: 'turn/end', seq: 2_003, time: 0, data: { turn: 2, reason: { kind: 'completed' } } })
        run.handlers().onSnapshot?.()
      } else {
        value = sessionState(2)
        run.handlers().onEvent({ type: 'turn/end', seq: 2, time: 0, data: { turn: 1, reason: { kind: 'completed' } } })
      }
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(gapAfterEcho ? 1 : 0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('expires an outage even when the next state read never returns', async () => {
    vi.useFakeTimers()
    const pending = Promise.withResolvers<unknown>()
    const state = vi.fn((_request: { sessionId: string }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        pending.resolve(cancelledFailure('session/state', new Error('state outage expired')))
      }, { once: true })
      return pending.promise
    }).mockResolvedValueOnce(carrierFailure('session/state', new Error('state unavailable')))
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(500)
      expect(state).toHaveBeenCalledTimes(2)
      expect(settled).toBeUndefined()
      expect(state.mock.calls[1]?.[1]?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(499)
      expect(settled).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toBe(1)
      await expect(task).resolves.toBe(1)
      expect(state.mock.calls[1]?.[1]?.aborted).toBe(true)
      expect(run.stdout()).toContain('within 1 s')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      pending.resolve({ ok: true, value: sessionState() })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('clears the independent outage deadline after a successful state read', async () => {
    vi.useFakeTimers()
    let value = sessionState()
    const state = vi.fn<() => Promise<unknown>>(async () => ({ ok: true, value }))
      .mockResolvedValueOnce(carrierFailure('session/state', new Error('temporary outage')))
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(500)
      expect(state).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
      await vi.advanceTimersByTimeAsync(2_000)
      expect(settled).toBeUndefined()
      value = sessionState(3)
      finishTurn(run, 'another-client' as SessionRequestId)
      await vi.advanceTimersByTimeAsync(0)
      await expect(task).resolves.toBe(0)
      expect(run.stdout()).not.toContain('within 1 s')
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it.each([
    ['prompt', 'session/not-found', 4],
    ['prompt', 'gateway/bad-request', 1],
    ['cancel', 'session/not-found', 4],
    ['cancel', 'gateway/bad-request', 1],
  ] as const)('settles terminal state failure with a pending %s RPC: %s', async (inputKind, code, exitCode) => {
    vi.useFakeTimers()
    const stateReply = Promise.withResolvers<unknown>()
    const inputReply = Promise.withResolvers<unknown>()
    const prompt = vi.fn((_request: { requestId: SessionRequestId }, signal?: AbortSignal) => {
      signal?.addEventListener('abort', () => {
        inputReply.resolve(cancelledFailure('session/prompt', new Error('attach stopped')))
      }, { once: true })
      return inputReply.promise
    })
    const cancel = vi.fn((_request: { sessionId: string }) => inputReply.promise)
    const state = vi.fn(() => stateReply.promise)
    const run = prepareRun(prompt, state, cancel)
    let settled: number | undefined
    const task = runAttach(run.args, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(state).toHaveBeenCalledOnce()
      run.input.write(inputKind === 'prompt' ? 'message in flight\nbuffered message\n' : '/cancel\nbuffered message\n')
      await vi.advanceTimersByTimeAsync(0)
      if (inputKind === 'prompt') expect(prompt).toHaveBeenCalledOnce()
      else expect(cancel).toHaveBeenCalledExactlyOnceWith({ sessionId: 'session-1' })
      stateReply.resolve({ ok: false, error: { code, message: 'state refused' } })
      await vi.advanceTimersByTimeAsync(0)
      expect(settled).toBe(exitCode)
      await expect(task).resolves.toBe(exitCode)
      if (inputKind === 'prompt') expect(prompt.mock.calls[0]?.[1]?.aborted).toBe(true)
      inputReply.resolve(carrierFailure('session/cancel', new Error('late response')))
      await vi.advanceTimersByTimeAsync(0)
      if (inputKind === 'prompt') expect(prompt).toHaveBeenCalledOnce()
      else expect(prompt).not.toHaveBeenCalled()
      expect(run.stdout()).not.toContain('message not sent')
      expect(run.stdout()).not.toContain('message submission not confirmed')
      expect(run.stdout()).not.toContain('cancel failed')
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      stateReply.resolve({ ok: true, value: sessionState() })
      inputReply.resolve({ ok: true, value: {} })
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
    }
  })

  it('bounds repeated uncertain state failures and reports the outage without flooding output', async () => {
    vi.useFakeTimers()
    const state = vi.fn(async () => carrierFailure('session/state', new Error('state unavailable')))
    const run = prepareRun(async () => ({ ok: true, value: {} }), state)
    let settled: number | undefined
    const task = runAttach({ ...run.args, reconnectTimeoutSeconds: 1 }, run.io).then(result => { settled = result; return result })
    try {
      await vi.advanceTimersByTimeAsync(1_000)
      expect(settled).toBe(1)
      await expect(task).resolves.toBe(1)
      expect(state).toHaveBeenCalledTimes(2)
      expect(vi.getTimerCount()).toBe(0)
      const errors = run.stdout().trim().split('\n')
        .map(line => JSON.parse(line) as Record<string, unknown>)
        .filter(event => event['type'] === 'error')
      expect(errors).toHaveLength(2)
      expect(errors.at(-1)?.['message']).toContain('within 1 s')
    } finally {
      run.stop()
      run.input.end()
      await task
      vi.useRealTimers()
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
      expect(vi.getTimerCount()).toBe(2)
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
    const state = vi.fn<(request: { sessionId: string }, signal?: AbortSignal) => Promise<unknown>>(async () => ({ ok: true, value }))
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
      expect(state).toHaveBeenCalledTimes(2)
      expect(state.mock.calls[1]?.[1]?.aborted).toBe(true)
      stale.resolve({ ok: false, error: { message: 'stale state unavailable' } })
      await stale.promise
      await vi.waitFor(() => { expect(state).toHaveBeenCalledTimes(3) })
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
