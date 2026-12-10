/**
 * Responsibilities: Verify attach interaction identity, disconnect recovery, question batches, and answer parsing.
 * Contracts: Redelivery keeps a request's terminal ref; cancellation reports interruption; valid answers settle once.
 * Constraints: Client component tests with a small Context and Remote-event fixture; no Host or network.
 */
import type { Context } from '@game-agent/kernel'
import type { SessionId } from '@game-agent/session/types'
import { describe, expect, it } from 'vitest'
import { installInteractions } from '../src/interactions.ts'
import type { ApprovalView, QuestionView } from '../src/render.ts'

type EventHandler = (request: unknown) => Promise<unknown>
type AgentAdapter = { readonly identity: (ctx: Context) => string | undefined; readonly resolve: (id: string) => Context | undefined }

function fixture() {
  const handlers = new Map<string, EventHandler>()
  const sessionCtx = {
    remote: {
      $on(event: string, handler: EventHandler) {
        handlers.set(event, handler)
        return () => { handlers.delete(event) }
      },
    },
  } as unknown as Context
  let adapter: AgentAdapter | undefined
  const ctx = {
    extend: () => sessionCtx,
    typert: {
      contexts: {
        registerClient(_key: string, registered: AgentAdapter) {
          adapter = registered
          return () => { adapter = undefined }
        },
      },
    },
  } as unknown as Context
  return {
    ctx,
    sessionCtx,
    handlers,
    adapter: () => adapter,
    emit: (event: string, request: unknown) => {
      const handler = handlers.get(event)
      if (handler === undefined) throw new Error(`no handler for ${event}`)
      return handler(request)
    },
  }
}

describe('attach interactions', () => {
  it('registers an agent Context for one Session and reuses an approval ref after interruption', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const sessionId = 'session-a' as SessionId
    const queue = installInteractions(f.ctx, sessionId, view => { views.push(view) }, { answer: true })
    expect(f.adapter()?.identity(f.sessionCtx)).toBe(sessionId)
    expect(f.adapter()?.identity(f.ctx)).toBeUndefined()
    expect(f.adapter()?.resolve(sessionId)).toBe(f.sessionCtx)
    expect(f.adapter()?.resolve('session-b')).toBeUndefined()

    const firstAbort = new AbortController()
    const first = f.emit('approval/request', {
      requestId: 'approval-1', agent: f.sessionCtx, toolName: 'write', callId: 'call-1', reason: 'outside workspace',
      signal: firstAbort.signal,
    })
    expect(queue.pending()).toEqual(['a1'])
    firstAbort.abort(new Error('connection carrier lost'))
    await expect(first).resolves.toBe('unavailable')
    expect(views.map(view => view.type === 'approval' ? view.state : view.state)).toEqual(['pending', 'interrupted'])
    expect(queue.pending()).toEqual([])

    const second = f.emit('approval/request', {
      requestId: 'approval-1', agent: f.sessionCtx, toolName: 'write', callId: 'call-1', reason: 'outside workspace',
      signal: new AbortController().signal,
    })
    expect(queue.pending()).toEqual(['a1'])
    expect(views.at(-1)).toMatchObject({ type: 'approval', ref: 'a1', requestId: 'approval-1', state: 'pending' })
    expect(queue.answerApproval('a1', true)).toBe(true)
    await expect(second).resolves.toBe('allowed-once')
    expect(views.at(-1)).toMatchObject({ type: 'approval', ref: 'a1', state: 'answered', outcome: 'allowed-once' })
    queue.dispose()
    expect(f.handlers.size).toBe(0)
  })

  it('settles a forwarded approval from its durable audit outcome without another prompt', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const forwarded = f.emit('approval/request', {
      requestId: 'approval-audit-1', agent: f.sessionCtx, toolName: 'write', callId: 'call-1',
      signal: new AbortController().signal,
    })

    expect(views).toMatchObject([{ type: 'approval', ref: 'a1', requestId: 'approval-audit-1', state: 'pending' }])
    expect(queue.settleApproval('approval-audit-1', 'unavailable')).toBe(true)
    await expect(forwarded).resolves.toBe('unavailable')
    expect(queue.pending()).toEqual([])
    expect(views).toHaveLength(1)
    expect(queue.settleApproval('approval-audit-1', 'unavailable')).toBe(false)
    queue.dispose()
  })

  it('shares one prompt when a stable request is redelivered before the old delivery aborts', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const firstAbort = new AbortController()
    const secondAbort = new AbortController()
    const request = (signal: AbortSignal) => f.emit('approval/request', {
      requestId: 'approval-overlap', agent: f.sessionCtx, toolName: 'write', callId: 'call-1', signal,
    })

    const first = request(firstAbort.signal)
    const redelivered = request(secondAbort.signal)
    expect(queue.pending()).toEqual(['a1'])
    expect(views).toMatchObject([{ type: 'approval', ref: 'a1', requestId: 'approval-overlap', state: 'pending' }])

    firstAbort.abort(new Error('connection carrier lost'))
    await expect(first).resolves.toBe('unavailable')
    expect(queue.pending()).toEqual(['a1'])
    expect(views).toHaveLength(1)
    expect(queue.answerApproval('a1', true)).toBe(true)
    await expect(redelivered).resolves.toBe('allowed-once')
    expect(views.at(-1)).toMatchObject({ type: 'approval', ref: 'a1', state: 'answered', outcome: 'allowed-once' })
    queue.dispose()
  })

  it('keeps identical approvals distinct and reuses their refs after redelivery', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const firstAbort = new AbortController()
    const secondAbort = new AbortController()
    const request = (requestId: string, signal: AbortSignal): Promise<unknown> => f.emit('approval/request', {
      requestId, agent: f.sessionCtx, toolName: 'write', callId: 'same-call', reason: 'same reason', signal,
    })
    const first = request('approval-1', firstAbort.signal)
    const second = request('approval-2', secondAbort.signal)

    expect(queue.pending()).toEqual(['a1', 'a2'])
    firstAbort.abort(new Error('connection carrier lost'))
    secondAbort.abort(new Error('connection carrier lost'))
    await expect(Promise.all([first, second])).resolves.toEqual(['unavailable', 'unavailable'])

    const firstRedelivery = request('approval-1', new AbortController().signal)
    const secondRedelivery = request('approval-2', new AbortController().signal)
    expect(queue.pending()).toEqual(['a1', 'a2'])
    expect(views.filter(view => view.type === 'approval' && view.state === 'pending')).toMatchObject([
      { ref: 'a1', requestId: 'approval-1' },
      { ref: 'a2', requestId: 'approval-2' },
      { ref: 'a1', requestId: 'approval-1' },
      { ref: 'a2', requestId: 'approval-2' },
    ])
    expect(queue.answerApproval('a1', true)).toBe(true)
    expect(queue.answerApproval('a2', false)).toBe(true)
    await expect(firstRedelivery).resolves.toBe('allowed-once')
    await expect(secondRedelivery).resolves.toBe('rejected')
    queue.dispose()
  })

  it('answers a question batch with selections and free text, retaining its ref after redelivery', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const questions = [
      { id: 'scope', question: 'Which scope?', options: [{ label: 'Full' }, { label: 'Focused' }], multiSelect: false },
      { id: 'notes', question: 'Any notes?' },
    ]
    const firstAbort = new AbortController()
    const first = f.emit('user-questions/request', { requestId: 'question-batch-1', questions, signal: firstAbort.signal })
    expect(queue.pending()).toEqual(['q1'])
    firstAbort.abort(new Error('connection carrier lost'))
    await expect(first).resolves.toEqual({ answers: [] })
    expect(views.at(-1)).toMatchObject({ type: 'question', ref: 'q1', state: 'interrupted' })

    const second = f.emit('user-questions/request', {
      requestId: 'question-batch-1', questions, signal: new AbortController().signal,
    })
    expect(queue.pending()).toEqual(['q1'])
    expect(queue.answerQuestion('q1', ['2', 'keep it short'])).toBeUndefined()
    await expect(second).resolves.toEqual({ answers: [
      { id: 'scope', selected: ['Focused'] },
      { id: 'notes', selected: [], custom: 'keep it short' },
    ] })
    expect(views.at(-1)).toMatchObject({ type: 'question', ref: 'q1', state: 'answered' })
    queue.dispose()
  })

  it('settles a request whose signal was already aborted before dispatch', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const abort = new AbortController()
    abort.abort(new Error('connection carrier lost'))

    await expect(f.emit('approval/request', {
      requestId: 'approval-already-aborted', agent: f.sessionCtx, toolName: 'write',
      signal: abort.signal,
    })).resolves.toBe('unavailable')
    expect(queue.pending()).toEqual([])
    expect(views).toMatchObject([{ type: 'approval', ref: 'a1', state: 'interrupted' }])
    queue.dispose()
  })

  it('withdraws every delivery when the Host cancels a stable request', async () => {
    const f = fixture()
    const views: (ApprovalView | QuestionView)[] = []
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, view => { views.push(view) }, { answer: true })
    const first = f.emit('approval/request', {
      requestId: 'approval-cancelled', agent: f.sessionCtx, toolName: 'write', signal: new AbortController().signal,
    })
    const secondAbort = new AbortController()
    const second = f.emit('approval/request', {
      requestId: 'approval-cancelled', agent: f.sessionCtx, toolName: 'write', signal: secondAbort.signal,
    })

    secondAbort.abort(new Error('client api: Remote event was cancelled by the Host'))
    await expect(Promise.all([first, second])).resolves.toEqual(['unavailable', 'unavailable'])
    expect(queue.pending()).toEqual([])
    expect(views.at(-1)).toMatchObject({ type: 'approval', ref: 'a1', state: 'withdrawn' })
    queue.dispose()
  })

  it('keeps an invalid question answer pending until every part has an answer', () => {
    const f = fixture()
    const queue = installInteractions(f.ctx, 'session-a' as SessionId, () => undefined, { answer: true })
    void f.emit('user-questions/request', {
      requestId: 'question-batch-2',
      questions: [{ id: 'one', question: 'First?' }, { id: 'two', question: 'Second?' }],
      signal: new AbortController().signal,
    })
    expect(queue.answerQuestion('q1', ['only one'])).toBe('question q1 has 2 part(s); separate answers with \';\'')
    expect(queue.pending()).toEqual(['q1'])
    queue.dispose()
  })
})
