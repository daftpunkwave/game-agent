/** Delivery gestures share pending state, report their settled outcome, and cancel with the plugin. */
import { afterEach, expect, it, vi } from 'vitest'
import type { SessionId } from '@game-agent/session/types'
import { PresentedOpenController } from '../src/client/present-open.ts'
import { brandString } from '@game-agent/brand'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const id = brandString<SessionId>('fork')
const url = 'api/present.open?sessionId=fork&seq=2&index=1'

it('coalesces concurrent card and mention gestures, then allows another open', async () => {
  const reply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValue(reply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const first = controller.open(id, 2, 1)
  // The coalesced gesture reports deliberate silence, so nothing announces a second handoff.
  await expect(controller.open(id, 2, 1)).resolves.toEqual({ kind: 'skipped' })
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher).toHaveBeenCalledWith(url, { method: 'POST', signal: expect.any(AbortSignal) as AbortSignal })
  expect(controller.state.getSnapshot()[url]).toBe('opening')
  reply.resolve(new Response(null, { status: 204 }))
  await expect(first).resolves.toEqual({ kind: 'opened' })
  expect(controller.state.getSnapshot()[url]).toBeUndefined()
  await controller.open(id, 2, 1)
  expect(fetcher).toHaveBeenCalledTimes(2)
  await controller.dispose()
})

it.each(['https://outside.example/path', '//outside.example/path', '../other?x=y&action=reveal#fragment', 'a\\b\n?redirect=https://outside.example'])('keeps URL-shaped coordinates and application names inside fixed native-action routes: %s', async (value) => {
  const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
    .mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const sessionId = brandString<SessionId>(value)
  const application = 'https://outside.example/open?x=y&action=reveal#fragment'
  const controller = new PresentedOpenController()
  await expect(controller.open(sessionId, 2, 1, 'open', application)).resolves.toEqual({ kind: 'opened' })
  await expect(controller.openChanged(sessionId, 9, 1, 'reveal')).resolves.toEqual({ kind: 'revealed' })

  expect(fetcher).toHaveBeenCalledTimes(2)
  for (const [index, [route, init]] of fetcher.mock.calls.entries()) {
    const target = new URL(route, 'https://host.example/')
    expect(target.origin).toBe('https://host.example')
    expect(target.pathname).toBe(index === 0 ? '/api/present.open' : '/api/changes.open')
    expect(target.hash).toBe('')
    expect(target.searchParams.get('sessionId')).toBe(value)
    expect(target.searchParams.get('seq')).toBe(index === 0 ? '2' : '9')
    expect(target.searchParams.get('index')).toBe('1')
    expect([...target.searchParams.keys()]).toEqual(['sessionId', 'seq', 'index', index === 0 ? 'application' : 'action'])
    if (index === 0) {
      expect(target.searchParams.get('application')).toBe(application)
      expect(target.searchParams.has('action')).toBe(false)
    } else {
      expect(target.searchParams.get('action')).toBe('reveal')
      expect(target.searchParams.has('application')).toBe(false)
    }
    expect(init?.method).toBe('POST')
  }
  await controller.dispose()
})

it('opens changed files through their own coordinates', async () => {
  const fetcher = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  await expect(controller.openChanged(id, 9, 1)).resolves.toEqual({ kind: 'opened' })
  expect(fetcher.mock.calls.map(call => call[0])).toEqual(['api/changes.open?sessionId=fork&seq=9&index=1'])
  expect(controller.state.getSnapshot()['api/changes.open?sessionId=fork&seq=9&index=1']).toBeUndefined()
  fetcher.mockResolvedValueOnce(new Response(null, { status: 422 }))
  await expect(controller.openChanged(id, 9, 1)).resolves.toEqual({ kind: 'failed', failure: 'openError' })
  expect(controller.state.getSnapshot()['api/changes.open?sessionId=fork&seq=9&index=1']).toBe('nativeUnavailable')
  await controller.dispose()
})

it.each(['http', 'network'])('publishes retryable %s failures', async (failure) => {
  const fetcher = vi.fn()
  if (failure === 'http') fetcher.mockResolvedValueOnce(new Response(null, { status: 500 }))
  else fetcher.mockRejectedValueOnce(new Error('offline'))
  fetcher.mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  await expect(controller.open(id, 2, 1)).resolves.toEqual({ kind: 'failed', failure: 'openError' })
  expect(controller.state.getSnapshot()[url]).toBe('error')
  await controller.open(id, 2, 1)
  expect(controller.state.getSnapshot()[url]).toBeUndefined()
  await controller.dispose()
})

it('awaits cancellation and prevents late state publication or new requests after disposal', async () => {
  const aborted = Promise.withResolvers<undefined>()
  const release = Promise.withResolvers<Response>()
  const fetcher = vi.fn((_url: string, { signal }: RequestInit) => {
    signal!.addEventListener('abort', () => { aborted.resolve(undefined) }, { once: true })
    return release.promise
  })
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const open = controller.open(id, 2, 1)
  const state = controller.state.getSnapshot()
  let disposed = false
  const disposal = controller.dispose().then(() => { disposed = true })
  await aborted.promise
  expect(disposed).toBe(false)
  release.resolve(new Response(null, { status: 204 }))
  await expect(open).resolves.toEqual({ kind: 'skipped' })
  await disposal
  expect(controller.state.getSnapshot()).toBe(state)
  // A disposed controller drops the gesture instead of claiming a handoff.
  await expect(controller.open(id, 2, 1)).resolves.toEqual({ kind: 'skipped' })
  expect(fetcher).toHaveBeenCalledOnce()
})

it.each(['open', 'reveal'] as const)('does not report a cancelled %s as a failure', async (action) => {
  vi.stubGlobal('fetch', vi.fn((_url: string, { signal }: RequestInit) => new Promise<Response>((_resolve, reject) => {
    signal!.addEventListener('abort', () => { reject(new DOMException('The operation was aborted.', 'AbortError')) }, { once: true })
  })))
  const controller = new PresentedOpenController()
  try {
    const pending = controller.open(id, 2, 1, action)
    const state = controller.state.getSnapshot()
    await controller.dispose()
    await expect(pending).resolves.toEqual({ kind: 'skipped' })
    expect(controller.state.getSnapshot()).toBe(state)
  } finally { await controller.dispose() }
})


it('shares pending state across open and reveal and retries the selected action', async () => {
  const reply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValueOnce(reply.promise).mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const revealing = controller.open(id, 2, 1, 'reveal')
  await controller.open(id, 2, 1)
  expect(controller.state.getSnapshot()[url]).toBe('revealing')
  expect(fetcher).toHaveBeenCalledOnce()
  expect(fetcher.mock.calls[0]?.[0]).toBe(`${url}&action=reveal`)
  reply.resolve(new Response(null, { status: 500 }))
  await expect(revealing).resolves.toEqual({ kind: 'failed', failure: 'revealError' })
  expect(controller.state.getSnapshot()[url]).toBe('revealError')
  await controller.open(id, 2, 1, 'reveal')
  expect(controller.state.getSnapshot()[url]).toBeUndefined()
  await controller.dispose()
})

it.each([null, {}, { name: 'host', available: 'yes', fileManager: 'finder' },
  { name: 'host', available: true, fileManager: 'unknown' }, 'invalid json', 'http', 'network',
])('makes invalid Host metadata retryable: %j', async (value) => {
  const host = { name: 'linux-host', available: true, fileManager: 'directory' }
  const fetcher = vi.fn()
  if (value === 'network') fetcher.mockRejectedValueOnce(new Error('offline'))
  else if (value === 'http') fetcher.mockResolvedValueOnce(new Response(null, { status: 500 }))
  else if (value === 'invalid json') fetcher.mockResolvedValueOnce(new Response('bad JSON'))
  else fetcher.mockResolvedValueOnce(Response.json(value))
  fetcher.mockResolvedValueOnce(Response.json(host))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  await controller.loadHost()
  expect(controller.host.getSnapshot()).toBe('error')
  await controller.loadHost()
  expect(controller.host.getSnapshot()).toEqual(host)
  await controller.dispose()
  await controller.loadHost()
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('coalesces metadata reads and suppresses their publication after disposal', async () => {
  const reply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValue(reply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const first = controller.loadHost()
  const second = controller.loadHost()
  expect(fetcher).toHaveBeenCalledOnce()
  const disposal = controller.dispose()
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true)
  reply.resolve(Response.json({ name: 'host', available: false, fileManager: null }))
  await Promise.all([first, second, disposal])
  expect(controller.host.getSnapshot()).toBeNull()
})


it('invalidates cached desktop metadata without eagerly fetching an unused Host', async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ name: 'old', available: false, fileManager: null }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  await controller.loadHost()
  controller.resetHost()
  expect(controller.host.getSnapshot()).toBeNull()
  expect(fetcher).toHaveBeenCalledOnce()
  fetcher.mockResolvedValue(Response.json({ name: 'new', available: true, fileManager: 'finder' }))
  await controller.loadHost()
  expect(controller.host.getSnapshot()).toMatchObject({ name: 'new', available: true })
  await controller.dispose()
})

it('discards a replaced Host response and keeps the new metadata request coalesced', async () => {
  const oldReply = Promise.withResolvers<Response>()
  const newReply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValueOnce(oldReply.promise).mockReturnValue(newReply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const oldLoad = controller.loadHost()
  controller.resetHost()
  expect((fetcher.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true)
  const newLoad = controller.loadHost()
  oldReply.resolve(Response.json({ name: 'old', available: false, fileManager: null }))
  await oldLoad
  expect(controller.host.getSnapshot()).toBeNull()
  const coalesced = controller.loadHost()
  expect(fetcher).toHaveBeenCalledTimes(2)
  newReply.resolve(Response.json({ name: 'new', available: true, fileManager: 'finder' }))
  await Promise.all([newLoad, coalesced])
  expect(controller.host.getSnapshot()).toMatchObject({ name: 'new' })
  await controller.dispose()
})


it('clears file-action failures with replaced Host metadata without replaying gestures', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ name: 'old', available: true, fileManager: 'finder' }))
    .mockResolvedValueOnce(new Response(null, { status: 422 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(Response.json({ name: 'new', available: true, fileManager: 'finder' }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    await controller.loadHost()
    await controller.open(id, 2, 1)
    await controller.openChanged(id, 9, 1, 'reveal')
    expect(controller.state.getSnapshot()).toEqual({
      [url]: 'nativeUnavailable',
      'api/changes.open?sessionId=fork&seq=9&index=1': 'revealError',
    })
    controller.resetHost()
    expect(controller.state.getSnapshot()).toEqual({})
    expect(controller.host.getSnapshot()).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(3)
    await controller.loadHost()
    expect(controller.host.getSnapshot()).toEqual({ name: 'new', available: true, fileManager: 'finder' })
    expect(fetcher.mock.calls.map(call => (call[1] as RequestInit | undefined)?.method)).toEqual([undefined, 'POST', 'POST', undefined])
  } finally { await controller.dispose() }
})

it.each(['open', 'reveal'] as const)('cancels a replaced connection\'s %s without reporting failure or replaying it', async (action) => {
  const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockImplementationOnce((_url, { signal }) => new Promise<Response>((_resolve, reject) => {
      signal!.addEventListener('abort', () => { reject(new DOMException('The operation was aborted.', 'AbortError')) }, { once: true })
    }))
    .mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    const opening = controller.open(id, 2, 1, action)
    controller.resetHost()
    expect(fetcher.mock.calls[0]?.[1].signal?.aborted).toBe(true)
    expect(fetcher).toHaveBeenCalledOnce()
    await expect(opening).resolves.toEqual({ kind: 'skipped' })
    expect(controller.state.getSnapshot()).toEqual({})
    await expect(controller.open(id, 2, 1, action)).resolves.toEqual({ kind: action === 'open' ? 'opened' : 'revealed' })
    expect(fetcher).toHaveBeenCalledTimes(2)
  } finally { await controller.dispose() }
})

it.each([204, 422, 500, 'network'] as const)('discards a replaced connection\'s late %s result and announcement', async (status) => {
  const reply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValue(reply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    const opening = controller.open(id, 2, 1)
    controller.resetHost()
    const state = controller.state.getSnapshot()
    if (status === 'network') reply.reject(new Error('offline'))
    else reply.resolve(new Response(null, { status }))
    const outcome = await opening
    expect(controller.state.getSnapshot()).toBe(state)
    expect(controller.state.getSnapshot()).toEqual({})
    expect(outcome).toEqual({ kind: 'skipped' })
    expect(fetcher).toHaveBeenCalledOnce()
  } finally {
    reply.resolve(new Response(null, { status: 204 }))
    await controller.dispose()
  }
})

it('allows a new gesture for the same changed file while the discarded request still settles', async () => {
  const oldReply = Promise.withResolvers<Response>()
  const newReply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValueOnce(oldReply.promise).mockReturnValue(newReply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  const changedUrl = 'api/changes.open?sessionId=fork&seq=9&index=1'
  try {
    const oldOpen = controller.openChanged(id, 9, 1)
    controller.resetHost()
    expect(fetcher).toHaveBeenCalledOnce()
    const newOpen = controller.openChanged(id, 9, 1, 'reveal')
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(fetcher.mock.calls[1]?.[0]).toBe(`${changedUrl}&action=reveal`)
    expect((fetcher.mock.calls[1]?.[1] as RequestInit).signal?.aborted).toBe(false)
    expect(controller.state.getSnapshot()).toEqual({ [changedUrl]: 'revealing' })
    await expect(controller.openChanged(id, 9, 1)).resolves.toEqual({ kind: 'skipped' })
    const state = controller.state.getSnapshot()
    oldReply.resolve(new Response(null, { status: 500 }))
    await expect(oldOpen).resolves.toEqual({ kind: 'skipped' })
    expect(controller.state.getSnapshot()).toBe(state)
    expect(fetcher).toHaveBeenCalledTimes(2)
    newReply.resolve(new Response(null, { status: 204 }))
    await expect(newOpen).resolves.toEqual({ kind: 'revealed' })
    expect(controller.state.getSnapshot()).toEqual({})
  } finally {
    oldReply.resolve(new Response(null, { status: 204 }))
    newReply.resolve(new Response(null, { status: 204 }))
    await controller.dispose()
  }
})

it('discards an acknowledged outcome if the connection changes before it reaches the gesture caller', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    const revealing = controller.open(id, 2, 1, 'reveal')
    await Promise.resolve()
    expect(controller.state.getSnapshot()).toEqual({})
    controller.resetHost()
    await expect(revealing).resolves.toEqual({ kind: 'skipped' })
    expect(fetcher).toHaveBeenCalledOnce()
  } finally { await controller.dispose() }
})

it('drains requests from both discarded and current connections on disposal', async () => {
  const oldReply = Promise.withResolvers<Response>()
  const newReply = Promise.withResolvers<Response>()
  const fetcher = vi.fn().mockReturnValueOnce(oldReply.promise).mockReturnValue(newReply.promise)
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    const oldOpen = controller.open(id, 2, 1)
    controller.resetHost()
    const newOpen = controller.open(id, 2, 1)
    expect(fetcher).toHaveBeenCalledTimes(2)
    const state = controller.state.getSnapshot()
    let disposed = false
    const disposal = controller.dispose().then(() => { disposed = true })
    expect(fetcher.mock.calls.map(call => (call[1] as RequestInit).signal?.aborted)).toEqual([true, true])
    newReply.resolve(new Response(null, { status: 204 }))
    await expect(newOpen).resolves.toEqual({ kind: 'skipped' })
    expect(disposed).toBe(false)
    oldReply.resolve(new Response(null, { status: 500 }))
    await expect(oldOpen).resolves.toEqual({ kind: 'skipped' })
    await disposal
    expect(disposed).toBe(true)
    expect(controller.state.getSnapshot()).toBe(state)
  } finally {
    oldReply.resolve(new Response(null, { status: 204 }))
    newReply.resolve(new Response(null, { status: 204 }))
    await controller.dispose()
  }
})

it.each(['open', 'reveal'] as const)('keeps an uncancelled %s AbortError retryable', async (action) => {
  const fetcher = vi.fn().mockRejectedValue(new DOMException('The operation was aborted.', 'AbortError'))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  try {
    await expect(controller.open(id, 2, 1, action)).resolves.toEqual({ kind: 'failed', failure: action === 'open' ? 'openError' : 'revealError' })
    expect((fetcher.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(false)
    expect(controller.state.getSnapshot()[url]).toBe(action === 'open' ? 'error' : 'revealError')
  } finally { await controller.dispose() }
})

it.each(['open', 'reveal'] as const)('reports an unavailable Host path for %s while retaining the declaration', async (action) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 422 })))
  const controller = new PresentedOpenController()
  await controller.open(id, 2, 1, action)
  expect(controller.state.getSnapshot()[url]).toBe('nativeUnavailable')
  await controller.dispose()
})


it('encodes an explicit application identifier without changing the file coordinates', async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  expect(await controller.open(id, 2, 1, 'open', '/Apps/A&B.app')).toEqual({ kind: 'opened' })
  expect(fetcher).toHaveBeenCalledWith(`${url}&application=%2FApps%2FA%26B.app`, { method: 'POST', signal: expect.any(AbortSignal) as AbortSignal })
  await controller.dispose()
})


it.each(['open', 'reveal'] as const)('clears %s progress after acknowledgement without retaining card success feedback', async (action) => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 204 })))
  const controller = new PresentedOpenController()
  await expect(controller.open(id, 2, 1, action)).resolves.toEqual({ kind: action === 'open' ? 'opened' : 'revealed' })
  expect(controller.state.getSnapshot()[url]).toBeUndefined()
  await controller.dispose()
})

it('keeps a later failure visible after an acknowledged open', async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
  vi.stubGlobal('fetch', fetcher)
  const controller = new PresentedOpenController()
  await controller.open(id, 2, 1)
  await controller.open(id, 2, 1)
  expect(controller.state.getSnapshot()[url]).toBe('error')
  await controller.dispose()
})
