// @vitest-environment jsdom
import { useSyncExternalStore, type ReactNode } from 'react'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { createClientTest, type TestClient, webApp } from '@game-agent/client-test-runtime/src/assembly/index.ts'
import type { SessionFollowFrame, SessionFollowRequest, SessionListValue } from '@game-agent/api-session-controller/types'
import type { Context } from '@game-agent/kernel'
import type {
  ISessions, SessionListState, SessionReference, SessionSnapshot,
} from '@game-agent/api-session-controller/client'
import type { ResourceProvider } from '@game-agent/client-resources/client'
import { makeTranslate, sessionSnapshot } from '@game-agent/client-test-runtime'
import type { ConversationViewsProps } from '@game-agent/client-ui-conversation/client'
import type { SidebarRightTabDefinition } from '@game-agent/client-ui-sidebar-right/client'
import { SESSION_FORMAT_VERSION, type SessionId } from '@game-agent/session/types'
import type { SubagentAddress } from '@game-agent/subagent/client'
import {
  ConversationSlotPanel, FixedChatConversationView, parseSubagentChatAddress,
  registerSidebarChat, sessionChatAddress, subagentChatAddress, SUBAGENT_CHAT_ID, type SidebarChatTabProps,
  type SubagentChatResource,
} from '../src/client/sidebar-chat/index.tsx'
import { SidebarChatTab } from '../src/client/sidebar-chat/index.tsx'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'

const PARENT = 'parent/a' as SessionId
const CHILD = 'child#1' as SessionId
const ADDRESS: SubagentAddress = {
  parentSessionId: PARENT,
  childSessionId: CHILD,
  mode: 'continuable',
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Sidebar chat address', () => {
  it('round-trips the child identity and direct-parent routing metadata', () => {
    const resource = subagentChatAddress(ADDRESS)
    expect(resource).toBe('game-agent-resource://subagentchat/session/child%231?parent=parent%2Fa&mode=continuable')
    expect(parseSubagentChatAddress(resource)).toEqual(ADDRESS)
    expect(parseSubagentChatAddress(subagentChatAddress({ ...ADDRESS, mode: 'one-shot' })))
      .toEqual({ ...ADDRESS, mode: 'one-shot' })
    expect(parseSubagentChatAddress(subagentChatAddress({ ...ADDRESS, mode: 'unknown' })))
      .toEqual({ ...ADDRESS, mode: 'unknown' })
  })

  it('addresses a root Session without a routing query', () => {
    const resource = sessionChatAddress(CHILD)
    expect(resource).toBe('game-agent-resource://subagentchat/session/child%231')
    expect(parseSubagentChatAddress(resource)).toBe(CHILD)
  })

  it.each([
    'not an address',
    'https://chat/session/child?parent=parent&mode=continuable',
    'game-agent-resource://other/session/child?parent=parent&mode=continuable',
    'game-agent-resource://subagentchat/other/child?parent=parent&mode=continuable',
    'game-agent-resource://subagentchat/session/child?mode=continuable',
    'game-agent-resource://subagentchat/session/child?parent=&mode=continuable',
    'game-agent-resource://subagentchat/session/child?parent=parent&mode=invalid',
    'game-agent-resource://subagentchat/session/%?parent=parent&mode=continuable',
    'game-agent-resource://subagentchat/session/%',
  ])('rejects %s', (address) => {
    expect(parseSubagentChatAddress(address)).toBeUndefined()
  })
})

describe('Sidebar chat registration', () => {
  it('registers the resource, tab, and child slot and retains the child for the resource lifetime', async () => {
    const release = vi.fn()
    const reference = {
      sessionId: CHILD,
      ready: Promise.resolve(undefined),
      release,
      [Symbol.dispose]: release,
    } as unknown as SessionReference
    const retain = vi.fn(() => reference)
    const refreshProjections = vi.fn(() => Promise.resolve())
    const refresh = vi.fn(() => Promise.resolve())
    const list = {
      getSnapshot: () => ({
        ids: [],
        byId: {
          [CHILD]: {
            displayTitle: 'Projected title',
            projectionValues: { subagent: { mode: 'continuable', label: 'Worker', seq: 1 } },
          },
        },
        phase: 'ready',
        projectionsBySession: {},
        jobsBySession: {},
      } as unknown as SessionListState),
      subscribe: () => () => {},
    }
    let provider: ResourceProvider<'subagentchat'> | undefined
    let definition: SidebarRightTabDefinition | undefined
    const registrations: { options: Record<string, unknown>; component: unknown }[] = []
    const disposers: (() => void)[] = []
    const openWorkspace = vi.fn(() => Promise.resolve())
    const ctx = {
      sessions: { retain, refreshProjections, refresh, list } as unknown as ISessions,
      resources: { register: (value: ResourceProvider<'subagentchat'>) => { provider = value; return () => {} } },
      sidebarRightTabs: { register: (value: SidebarRightTabDefinition) => { definition = value; return () => {} } },
      slots: {
        inject: (_name: string, install: () => () => void) => install(),
        register: (options: Record<string, unknown>, component: unknown) => {
          registrations.push({ options, component })
          return () => {}
        },
      },
      effect: (install: () => unknown) => { install(); return () => {} },
    } as unknown as Context
    const childSnapshot = list.getSnapshot
    list.getSnapshot = () => {
      const snapshot = childSnapshot()
      return { ...snapshot, byId: { ...snapshot.byId, [PARENT]: { ...snapshot.byId[CHILD]!, displayTitle: 'Root title', projectionValues: {} } } }
    }

    const openResource = vi.fn()
    let onScreen: SessionId | undefined = PARENT
    registerSidebarChat(
      Object.assign(ctx, {
        uiWorkspace: { openWorkspace },
        sidebarRight: { openResource, mounted: { getSnapshot: () => onScreen } },
        effect: (install: () => (() => void) | undefined) => {
          const dispose = install()
          if (dispose !== undefined) disposers.push(dispose)
          return () => {}
        },
      }),
      (key: string) => key === 'sidebar.chat' ? 'Chat' : key,
    )

    expect(definition?.id).toBe(SUBAGENT_CHAT_ID)
    expect(definition?.kind).toBe('subagentchat')
    expect(definition?.canOpen?.(subagentChatAddress(ADDRESS))).toBe(true)
    expect(definition?.canOpen?.('game-agent-resource://subagentchat/invalid')).toBe(false)
    expect(definition?.title(subagentChatAddress(ADDRESS))).toBe('Worker')
    expect(definition?.title(subagentChatAddress({ ...ADDRESS, childSessionId: 'unknown' as SessionId }))).toBe('unknown')
    expect(definition?.title(sessionChatAddress(PARENT))).toBe('Root title')
    expect(definition?.title('invalid')).toBe('Chat')
    expect(registrations.map(entry => entry.options.name)).toEqual([
      'sidebar.right.pane.tab',
      'sidebar.chat.conversation',
      'shell.overlay',
    ])
    expect(registrations[0]?.options.locale).toBe('subagent')
    const tabActions = registrations[0]?.options.inject as () => { retry: () => void }
    tabActions().retry()
    expect(refresh).toHaveBeenCalledOnce()
    // A dropped root Session opens in the on-screen Session's Sidebar column.
    const drop = registrations[2]?.options.inject as () => {
      hooks: { sessionDrag: { getSnapshot: () => { sessionId: SessionId } | undefined } }
      openAside: (sessionId: SessionId, paneId?: string) => void
    }
    drop().openAside(CHILD)
    expect(openResource).toHaveBeenCalledWith(sessionChatAddress(CHILD), { kind: 'subagentchat', destination: 'sidebar' })
    drop().openAside(CHILD, 'pane-2')
    expect(openResource).toHaveBeenLastCalledWith(sessionChatAddress(CHILD), { kind: 'subagentchat', paneId: 'pane-2' })
    onScreen = undefined
    drop().openAside(CHILD)
    expect(openResource).toHaveBeenCalledTimes(2)
    onScreen = PARENT
    // The tracker compares the dragged row with the Sidebar's on-screen Session and stops listening on disposal.
    const dragStart = (): void => {
      const event = new Event('dragstart', { bubbles: true })
      Object.defineProperty(event, 'dataTransfer', { value: { getData: () => CHILD } })
      document.body.dispatchEvent(event)
    }
    dragStart()
    expect(drop().hooks.sessionDrag.getSnapshot()?.sessionId).toBe(CHILD)
    document.body.dispatchEvent(new Event('dragend', { bubbles: true }))
    for (const dispose of disposers) dispose()
    dragStart()
    expect(drop().hooks.sessionDrag.getSnapshot()).toBeUndefined()
    // A Workspace picked in the child's Hero opens as the main Session, as it does in the main Conversation.
    const children = registrations[0]?.options.children as {
      'sidebar.chat.conversation': { inject: { openWorkspace: (workspaceId: string, adopt: () => void) => Promise<void> } }
    }
    const adopt = vi.fn()
    await children['sidebar.chat.conversation'].inject.openWorkspace('workspace-1', adopt)
    expect(openWorkspace).toHaveBeenCalledWith('workspace-1', adopt)

    const controller = new AbortController()
    const stream = provider!.open(subagentChatAddress(ADDRESS), { signal: controller.signal })[Symbol.asyncIterator]()
    expect(await stream.next()).toEqual({ done: false, value: { ok: true, value: { address: ADDRESS, reference } } })
    expect(refreshProjections).not.toHaveBeenCalled()
    expect(retain).toHaveBeenCalledWith(ADDRESS, { source: 'sidebarChat', facets: { conversation: true }, signal: controller.signal })
    const completion = stream.next()
    await Promise.resolve()
    controller.abort()
    expect(await completion).toEqual({ done: true, value: undefined })
    expect(release).toHaveBeenCalledOnce()

    const abortedAfterYield = new AbortController()
    const yielded = provider!.open(subagentChatAddress(ADDRESS), { signal: abortedAfterYield.signal })[Symbol.asyncIterator]()
    expect((await yielded.next()).done).toBe(false)
    abortedAfterYield.abort()
    expect(await yielded.next()).toEqual({ done: true, value: undefined })
    expect(release).toHaveBeenCalledTimes(2)

    const alreadyAborted = new AbortController()
    alreadyAborted.abort()
    const stopped = provider!.open(subagentChatAddress(ADDRESS), { signal: alreadyAborted.signal })[Symbol.asyncIterator]()
    expect(await stopped.next()).toEqual({ done: true, value: undefined })
    expect(retain).toHaveBeenCalledTimes(2)
    expect(release).toHaveBeenCalledTimes(2)

    const invalid = provider!.open('invalid', { signal: new AbortController().signal })[Symbol.asyncIterator]()
    await expect(invalid.next()).rejects.toThrow('invalid chat resource address')

    const internalError = new Error('retention invariant failed')
    retain.mockImplementationOnce(() => { throw internalError })
    const broken = provider!.open(sessionChatAddress(PARENT), { signal: new AbortController().signal })[Symbol.asyncIterator]()
    await expect(broken.next()).rejects.toBe(internalError)
    expect(release).toHaveBeenCalledTimes(2)
  })
})

describe('Sidebar chat components', () => {
  it('binds a live resource reference around the child Session slot', () => {
    const reference = { sessionId: CHILD } as SessionReference
    let snapshot = { status: 'loading', value: undefined, failure: undefined } as const
    const SessionProvider = vi.fn(({ children }: { children: ReactNode }) => <>{children}</>)
    const renderSlot = vi.fn(() => <span>child conversation</span>)
    const props = {
      useTabInfo: () => ({ tab: { contentId: subagentChatAddress(ADDRESS) } }),
      useResource: () => snapshot,
      SessionProvider,
      renderSlot,
    } as unknown as SidebarChatTabProps
    const view = render(<SidebarChatTab {...props} />)
    expect(view.container.textContent).toBe('')

    snapshot = { status: 'live', value: { address: ADDRESS, reference }, failure: undefined } as never
    view.rerender(<SidebarChatTab {...props} />)
    expect(view.getByText('child conversation')).toBeTruthy()
    expect(SessionProvider).toHaveBeenCalledWith(expect.objectContaining({ session: reference }), {})
    expect(renderSlot).toHaveBeenCalledWith('sidebar.chat.conversation', {})
  })

  it.each([
    ['session/not-found', 'sidebar.chat.notFound'],
    ['gateway/disconnected', 'sidebar.chat.error'],
  ])('renders %s without a Session reference and offers retry', (code, label) => {
    const retry = vi.fn()
    const SessionProvider = vi.fn(() => null)
    const renderSlot = vi.fn(() => null)
    const props = {
      useTabInfo: () => ({ tab: { contentId: sessionChatAddress(CHILD) } }),
      useResource: () => ({ status: 'failed', value: undefined, failure: { code, message: 'unavailable', data: {} } }),
      SessionProvider,
      renderSlot,
      retry,
      t: (key: string) => key,
    } as unknown as SidebarChatTabProps
    const view = render(<SidebarChatTab {...props} />)
    expect(view.getByRole('alert').textContent).toContain(label)
    fireEvent.click(view.getByRole('button', { name: 'retry' }))
    expect(retry).toHaveBeenCalledOnce()
    expect(SessionProvider).not.toHaveBeenCalled()
    expect(renderSlot).not.toHaveBeenCalled()
  })

  it.each(Object.entries({ zh, en, ja, es, fr, de, ru, pt }))('localizes the unavailable chat and retry in %s', (_language, dictionary) => {
    expect(Object.keys(dictionary).sort()).toEqual(Object.keys(zh).sort())
    const props = {
      useTabInfo: () => ({ tab: { contentId: sessionChatAddress(CHILD) } }),
      useResource: () => ({ status: 'failed', value: undefined, failure: { code: 'session/not-found' } }),
      SessionProvider: () => null,
      renderSlot: () => null,
      retry: vi.fn(),
      t: makeTranslate(dictionary),
    } as unknown as SidebarChatTabProps
    const view = render(<SidebarChatTab {...props} />)
    expect(view.getByRole('alert').textContent).toContain(dictionary['sidebar.chat.notFound'])
    expect(view.getByRole('button', { name: dictionary.retry })).toBeTruthy()
    expect(dictionary['sidebar.chat.error']).not.toBe('')
  })

  it.each([
    {
      name: 'active',
      session: { blank: false, awaitingFirstTurn: false, running: false },
      summaryBlank: false,
      expected: { phase: 'active', hero: false },
    },
    {
      name: 'hero',
      session: { blank: true, awaitingFirstTurn: true, running: false, openState: 'open' },
      summaryBlank: true,
      expected: { phase: 'hero', hero: true },
    },
    {
      name: 'prompt attempted',
      session: { blank: true, awaitingFirstTurn: true, running: false, openState: 'open', promptAttempted: true },
      summaryBlank: false,
      expected: { phase: 'active', hero: false },
    },
    {
      name: 'loading',
      session: { blank: true, awaitingFirstTurn: true, running: false, openState: 'loading' },
      summaryBlank: false,
      expected: { phase: 'settling', hero: false },
    },
    {
      name: 'continuable child without parent availability',
      session: {
        blank: false,
        awaitingFirstTurn: false,
        running: false,
        subagent: { address: ADDRESS },
      },
      summaryBlank: false,
      expected: { phase: 'active', hero: false },
    },
  ])('derives the $name embedded phase and fixes the local view to Chat', ({ session: patch, summaryBlank, expected }) => {
    const snapshot = { ...sessionSnapshot(CHILD), ...patch } as SessionSnapshot
    const renderFactorySlot = vi.fn(() => null)
    const openWorkspace = vi.fn()
    render(<ConversationSlotPanel {...({
      sessionId: CHILD,
      useSession: (select: (value: SessionSnapshot) => unknown) => select(snapshot),
      useConversation: (select: (value: { activeTargets: ReadonlySet<string> }) => unknown) => select({ activeTargets: new Set() }),
      useSessions: (select: (value: SessionListState) => unknown) => select({
        ids: [], byId: { [CHILD]: { blank: summaryBlank } }, phase: 'ready', projectionsBySession: {}, jobsBySession: {},
      } as unknown as SessionListState),
      renderFactorySlot,
    } as unknown as Parameters<typeof ConversationSlotPanel>[0])} openWorkspace={openWorkspace} />)
    expect(renderFactorySlot).toHaveBeenCalledWith(
      'conversation.content',
      { variant: 'embedded', ...expected, onWorkspaceSelected: openWorkspace },
      { slots: { views: FixedChatConversationView } },
    )
  })

  it('routes the fixed local view through the ordinary Conversation Session slot', () => {
    const renderSlot = vi.fn(() => null)
    render(<FixedChatConversationView {...({ renderSlot } as unknown as ConversationViewsProps)} />)
    expect(renderSlot).toHaveBeenCalledWith('conversation.session', { view: 'chat' })
  })
})

const realResourceIt = createClientTest({
  roster: webApp.closure(['@game-agent/api-session-controller', '@game-agent/client-resources']),
})

async function realResourceBench(start: () => Promise<TestClient>) {
  const client = await start()
  const { ctx } = client
  client.mock.stream('session/follow', (args, stream) => {
    const request = args[0] as SessionFollowRequest
    expect(request.address).toEqual({ kind: 'session', sessionId: CHILD })
    const snapshot: Extract<SessionFollowFrame, { type: 'snapshot' }> = {
      type: 'snapshot',
      header: { version: SESSION_FORMAT_VERSION, id: CHILD, createdAt: 0, isSeeded: false },
      cursor: -1,
      records: [],
      hasMore: false,
      projections: { asOfSeq: -1, values: {} },
      assistantStream: { revision: 0 },
    }
    stream.push(snapshot)
  })
  ctx.provide('sidebarRightTabs', { register: () => () => {} } as never)
  ctx.provide('uiWorkspace', { openWorkspace: () => Promise.resolve() } as never)
  ctx.provide('sidebarRight', { mounted: { getSnapshot: () => undefined } } as never)
  registerSidebarChat(ctx, (key: string) => key)
  const source = ctx.resources.source(sessionChatAddress(CHILD))
  return { client, sessions: ctx.sessions, source }
}

function listedSession(sessionId: SessionId): SessionListValue['items'][number] {
  return { sessionId, agentAvailable: true, updatedAt: 1, running: false, blank: false }
}

function resourceValue(source: Awaited<ReturnType<typeof realResourceBench>>['source']): SubagentChatResource {
  return source.getSnapshot().value as SubagentChatResource
}

function realResourcePanel(source: Awaited<ReturnType<typeof realResourceBench>>['source'], retry: () => void) {
  return {
    useTabInfo: () => ({ tab: { contentId: sessionChatAddress(CHILD) } }),
    useResource: () => useSyncExternalStore(source.subscribe, source.getSnapshot),
    SessionProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
    renderSlot: () => <span>restored conversation</span>,
    retry,
    t: (key: string) => key,
  } as unknown as SidebarChatTabProps
}

describe('Sidebar chat public real resources', () => {
  realResourceIt('reports an unavailable restored root as a failure and recovers through a catalog retry', async ({ mock, start }) => {
    mock.remote.session.list.mockResolvedValue({ ok: true, value: { items: [listedSession(PARENT)] } })
    const { client, sessions, source } = await realResourceBench(start)
    await vi.waitFor(() => { expect(sessions.list.getSnapshot().phase).toBe('ready') })
    const retain = vi.spyOn(sessions, 'retain')
    const pin = new AbortController()
    client.ctx.resources.pin(sessionChatAddress(CHILD), pin.signal)
    onTestFinished(() => { pin.abort() })
    const props = realResourcePanel(source, () => { void sessions.refresh() })
    const view = render(<SidebarChatTab {...props} />)
    await act(async () => {
      await vi.waitFor(() => {
        expect(source.getSnapshot()).toMatchObject({
          status: 'failed', value: undefined,
          failure: { code: 'session/not-found', details: { sessionId: CHILD }, isDSHRemoteError: true, name: 'RemoteError' },
        })
      })
    })
    expect(view.getByRole('alert').textContent).toContain('sidebar.chat.notFound')
    expect(retain).not.toHaveBeenCalled()
    expect(sessions.binding(CHILD)).toBeUndefined()
    expect(sessions.retainInfo(CHILD).getSnapshot()).toEqual({ referenceCount: 0, retainedBy: {} })
    expect(mock.log.requests('session/follow')).toHaveLength(0)
    expect(mock.log.requests('session/create')).toHaveLength(0)

    mock.remote.session.list.mockResolvedValue({ ok: true, value: { items: [listedSession(PARENT), listedSession(CHILD)] } })
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'retry' }))
      await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('live') })
      await resourceValue(source).reference.ready
    })
    expect(resourceValue(source).address).toBe(CHILD)
    expect(view.queryByRole('alert')).toBeNull()
    expect(view.getByText('restored conversation')).toBeTruthy()
    expect(retain).toHaveBeenCalledOnce()
    expect(sessions.retainInfo(CHILD).getSnapshot()).toMatchObject({ referenceCount: 1, retainedBy: { sidebarChat: 1 } })
    view.unmount()
    expect(sessions.retainInfo(CHILD).getSnapshot()).toMatchObject({ referenceCount: 1, retainedBy: { sidebarChat: 1 } })
    pin.abort()
    await vi.waitFor(() => { expect(sessions.binding(CHILD)).toBeUndefined() })
    expect(sessions.retainInfo(CHILD).getSnapshot()).toEqual({ referenceCount: 0, retainedBy: {} })
    await client.flush()
  }, 60_000)

  realResourceIt('waits for the first catalog before retaining a restored root', async ({ mock, start }) => {
    const list = Promise.withResolvers<{ ok: true; value: SessionListValue }>()
    mock.remote.session.list.mockReturnValueOnce(list.promise)
    onTestFinished(() => { list.resolve({ ok: true, value: { items: [] } }) })
    const { client, sessions, source } = await realResourceBench(start)
    expect(sessions.list.getSnapshot().phase).toBe('pending')
    const retain = vi.spyOn(sessions, 'retain')
    const unsubscribe = source.subscribe(() => {})
    onTestFinished(unsubscribe)
    await client.flush()
    expect(source.getSnapshot()).toEqual({ status: 'loading', value: undefined, failure: undefined })
    expect(retain).not.toHaveBeenCalled()
    expect(mock.log.requests('session/follow')).toHaveLength(0)

    list.resolve({ ok: true, value: { items: [listedSession(CHILD)] } })
    await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('live') })
    await resourceValue(source).reference.ready
    expect(resourceValue(source).address).toBe(CHILD)
    expect(retain).toHaveBeenCalledOnce()
    expect(sessions.retainInfo(CHILD).getSnapshot()).toMatchObject({
      referenceCount: 1, retainedBy: { sidebarChat: 1 }, retainedFacets: { conversation: 1 }, connectionCount: 1,
    })
    unsubscribe()
    await vi.waitFor(() => { expect(sessions.binding(CHILD)).toBeUndefined() })
    expect(source.getSnapshot()).toEqual({ status: 'loading', value: undefined, failure: undefined })
  })

  realResourceIt('fails only after the first ready catalog proves the restored root unavailable', async ({ mock, start }) => {
    const list = Promise.withResolvers<{ ok: true; value: SessionListValue }>()
    mock.remote.session.list.mockReturnValueOnce(list.promise)
    onTestFinished(() => { list.resolve({ ok: true, value: { items: [] } }) })
    const { client, sessions, source } = await realResourceBench(start)
    const retain = vi.spyOn(sessions, 'retain')
    const unsubscribe = source.subscribe(() => {})
    onTestFinished(unsubscribe)
    await client.flush()
    expect(sessions.list.getSnapshot().phase).toBe('pending')
    expect(source.getSnapshot()).toEqual({ status: 'loading', value: undefined, failure: undefined })
    expect(retain).not.toHaveBeenCalled()

    list.resolve({ ok: true, value: { items: [] } })
    await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('failed') })
    expect(source.getSnapshot()).toMatchObject({ value: undefined, failure: { code: 'session/not-found' } })
    expect(retain).not.toHaveBeenCalled()
    expect(sessions.binding(CHILD)).toBeUndefined()
    expect(mock.log.requests('session/follow')).toHaveLength(0)
  })

  realResourceIt('keeps a resident root reference independent of catalog membership', async ({ mock, start }) => {
    mock.remote.session.list.mockResolvedValue({ ok: true, value: { items: [listedSession(CHILD)] } })
    const { sessions, source } = await realResourceBench(start)
    await vi.waitFor(() => { expect(sessions.list.getSnapshot().phase).toBe('ready') })
    const resident = sessions.retain(CHILD, { source: 'controllerOperation', connection: false })
    onTestFinished(() => { resident.release() })
    await resident.ready
    mock.streams.push('$events', { type: 'emit', event: 'api-session/removed', args: [CHILD] })
    await mock.streams.drained('$events')
    await vi.waitFor(() => { expect(sessions.list.getSnapshot().byId[CHILD]).toBeUndefined() })

    const unsubscribe = source.subscribe(() => {})
    onTestFinished(unsubscribe)
    await vi.waitFor(() => { expect(source.getSnapshot().status).toBe('live') })
    expect(resourceValue(source).reference.binding).toBe(resident.binding)
    expect(sessions.retainInfo(CHILD).getSnapshot()).toMatchObject({
      referenceCount: 2, retainedBy: { controllerOperation: 1, sidebarChat: 1 },
    })
    unsubscribe()
    await vi.waitFor(() => { expect(sessions.retainInfo(CHILD).getSnapshot().referenceCount).toBe(1) })
    expect(sessions.binding(CHILD)).toBe(resident.binding)
    resident.release()
    await vi.waitFor(() => { expect(sessions.binding(CHILD)).toBeUndefined() })
  })

  realResourceIt('does not retain a late catalog target after its pending resource is released', async ({ mock, start }) => {
    const list = Promise.withResolvers<{ ok: true; value: SessionListValue }>()
    mock.remote.session.list.mockReturnValueOnce(list.promise)
    onTestFinished(() => { list.resolve({ ok: true, value: { items: [] } }) })
    const { client, sessions, source } = await realResourceBench(start)
    const retain = vi.spyOn(sessions, 'retain')
    const subscriptionDisposed = vi.fn()
    const subscribe = sessions.list.subscribe.bind(sessions.list)
    const subscription = vi.spyOn(sessions.list, 'subscribe').mockImplementation((listener) => {
      const dispose = subscribe(listener)
      return () => { subscriptionDisposed(); dispose() }
    })
    const unsubscribe = source.subscribe(() => {})
    onTestFinished(unsubscribe)
    await client.flush()
    expect(subscription).toHaveBeenCalledOnce()
    unsubscribe()
    await client.flush()
    expect(subscriptionDisposed).toHaveBeenCalledOnce()
    list.resolve({ ok: true, value: { items: [listedSession(CHILD)] } })
    await vi.waitFor(() => { expect(sessions.list.getSnapshot().phase).toBe('ready') })
    await client.flush()
    expect(source.getSnapshot()).toEqual({ status: 'loading', value: undefined, failure: undefined })
    expect(retain).not.toHaveBeenCalled()
    expect(sessions.binding(CHILD)).toBeUndefined()
    expect(sessions.retainInfo(CHILD).getSnapshot()).toEqual({ referenceCount: 0, retainedBy: {} })
    expect(mock.log.requests('session/follow')).toHaveLength(0)
  })
})
