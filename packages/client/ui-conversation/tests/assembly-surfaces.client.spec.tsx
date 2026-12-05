// @vitest-environment jsdom
import { syncedConfig } from '@game-agent/client-test-runtime'
import { apply as applyMenus, inject as injectMenus } from '@game-agent/client-ui-context-menu/client'
/** Conversation assembly acceptance independent of Tool presentation. */
import './control-row-dom.ts'
import { createSnapshotStore } from '@game-agent/client-store'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { act, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { LocaleRuntime } from '@game-agent/client-locale/client'
import type { ISession } from '@game-agent/api-session-controller/client'
import type { PropsRenderSlots, PropsRenderFactories } from '@game-agent/client-ui-slots'
import { apply as applyLayout, inject as injectLayout } from '@game-agent/client-ui-layout/client'
import { apply as applySidebar, inject as injectSidebar } from '@game-agent/client-ui-sidebar/client'
import ShortcutsService from '@game-agent/client-shortcuts/client'
import type { ConversationContentInputProps } from '../src/client/contract/slots.ts'
import type { ConversationConfig } from '../src/types.ts'
import {
  RemoteError, SlotTestRuntime, usePinnedBrowserLanguages, stubConfigForm,
} from '@game-agent/client-test-runtime'
import { InputHub } from '../src/client/input/hub.ts'
import { apply, inject, type EmptyWorkspaceOwnerProps } from '@game-agent/client-ui-conversation/client'
import type { SessionId } from '@game-agent/session/types'
import type { WorkspaceId } from '@game-agent/workspace/types'

// jsdom implements no Range geometry (Lexical's scroll-into-view measures the
// caret with one once the surface is genuinely contenteditable).
Range.prototype.getBoundingClientRect = () => ({
  top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}),
})


usePinnedBrowserLanguages('zh-CN')


const SID = 's1' as SessionId

declare module '@game-agent/client-ui-slots' {
  interface SlotMap {
    'start-occurrence': { kind: 'single'; scope: 'session' }
  }
}

/** jsdom has no ResizeObserver; the composer seat publishes its height through one. */
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
})

type AppRootProps = PropsRenderSlots<'main'>
function AppRoot({ renderSlot }: AppRootProps) {
  return <>{renderSlot('main', {}, { entryKey: 'conversation' })}</>
}

const LAYOUT_CHILDREN = {
  'main': { kind: 'keyed', scope: 'root' },
} as const

function provideWorkspaceNavigation(runtime: SlotTestRuntime): (id: SessionId) => void {
  let mainReference: ReturnType<typeof runtime.sessions.retain> | undefined
  const openSession = (id: SessionId): void => {
    const next = runtime.sessions.retain(id, { source: 'mainView', facets: { conversation: true } })
    mainReference?.release()
    mainReference = next
  }
  runtime.ctx.provide('uiWorkspace', {
    openWorkspace: vi.fn(async (_workspaceId: WorkspaceId, beforeOpen: (id: SessionId) => void) => {
      beforeOpen(SID)
      openSession(SID)
    }),
    openSession,
    startSession: vi.fn(),
  } as never)
  return openSession
}

function WorkspaceProbe({ open }: EmptyWorkspaceOwnerProps) {
  const [count, setCount] = useState(0)
  return (
    <button data-testid="workspace-probe" onClick={() => { setCount(value => value + 1) }}>
      {String(open)}:{count}
    </button>
  )
}

async function bench(opts?: { blank?: boolean }) {
  const runtime = await SlotTestRuntime.create()
  const openSession = provideWorkspaceNavigation(runtime)
  runtime.ctx.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
  const locale = new LocaleRuntime(runtime.ctx)
  runtime.ctx.provide('locale', locale)
  runtime.slots.installLocale(locale)
  runtime.ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
  await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
  await runtime.sessions.add({
    id: SID,
    summary: { title: 'S', displayTitle: 'S', cwd: '/proj' },
    ...(opts?.blank === true ? { snapshot: { blank: true } } : {}),
    session: {
      loadOlder: vi.fn<ISession['loadOlder']>(),
      prompt: vi.fn<ISession['prompt']>(async () => ({ ok: true, value: { accepted: true } })),
    },
  })
  openSession(SID)
  await runtime.root.declare(LAYOUT_CHILDREN, AppRoot)
  await runtime.mount({ inject: [...inject], apply }, syncedConfig({ busyEnter: 'queue', maxConcurrentFileUploads: 2 }))
  return runtime
}

const START_PAGE_KEYS = ['npc-management', 'game-integration', 'behavior-tree', 'deployment'] as const
const NAVIGATION_KEYS = ['overview', ...START_PAGE_KEYS]
const START_PAGE_LOCALES = [
  ['zh', ['NPC管理', '游戏接入', '行为树', '部署', '返回']],
  ['en', ['NPC management', 'Game integration', 'Behavior tree', 'Deployment', 'Back']],
  ['ja', ['NPC管理', 'ゲーム接続', 'ビヘイビアツリー', 'デプロイ', '戻る']],
  ['es', ['Gestión de NPC', 'Integración de juegos', 'Árbol de comportamiento', 'Despliegue', 'Volver']],
  ['fr', ['Gestion des PNJ', 'Intégration de jeux', 'Arbre de comportement', 'Déploiement', 'Retour']],
  ['de', ['NPC-Verwaltung', 'Spielanbindung', 'Verhaltensbaum', 'Bereitstellung', 'Zurück']],
  ['ru', ['Управление NPC', 'Подключение игры', 'Дерево поведения', 'Развёртывание', 'Назад']],
  ['pt', ['Gestão de NPCs', 'Integração de jogos', 'Árvore de comportamento', 'Implantação', 'Voltar']],
] as const

async function startPagesBench(
  configuration: { showStartPages?: boolean } = { showStartPages: true },
  options: { withoutLayout?: boolean; noSession?: boolean } = {},
) {
  const runtime = await SlotTestRuntime.create()
  onTestFinished(() => runtime.dispose())
  const errors = vi.fn()
  onTestFinished(runtime.slots.onEntryError(errors))
  const openSession = provideWorkspaceNavigation(runtime)
  const openWorkspace = vi.spyOn(runtime.ctx.uiWorkspace, 'openWorkspace')
  runtime.ctx.provide('configForms', {
    developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope,
  } as never)
  const locale = new LocaleRuntime(runtime.ctx)
  runtime.ctx.provide('locale', locale)
  for (const [id] of START_PAGE_LOCALES.slice(2)) {
    runtime.ctx.effect(() => locale.addLanguage({ id, label: id, fallback: 'en' }))
  }
  runtime.slots.installLocale(locale)
  await runtime.mount(ShortcutsService, syncedConfig({}))
  await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
  if (options.withoutLayout === true) {
    await runtime.root.declare(LAYOUT_CHILDREN, AppRoot)
  } else {
    runtime.releasePanelInfoSource()
    runtime.ctx.provide('theme', {
      getTheme: () => ({
        preference: 'light', active: { id: 'light', colorScheme: 'light', tokens: {} },
        fontSizes: { text: 14, code: 13, terminal: 13 },
        fontFamilies: { text: '', code: '', terminal: '' },
      }),
    } as never)
    await runtime.mount({ inject: [...injectLayout], apply: applyLayout })
    await runtime.mount({ inject: [...injectSidebar], apply: applySidebar })
    runtime.ctx.slots.inject('sidebar.panellist', () => runtime.ctx.slots.register({
      name: 'sidebar.panellist', id: 'schedules', order: 100, label: 'Automations',
    }, () => null))
  }
  if (options.noSession !== true) {
    await runtime.sessions.add({
      id: SID, summary: { title: 'S', displayTitle: 'S', cwd: '/proj', blank: true }, snapshot: { blank: true },
    })
    openSession(SID)
    await runtime.workspaces.update((draft) => {
      draft.items = [{ workspaceId: 'w1', title: 'Proj', path: '/proj', sessionIds: [SID] }] as never
    })
  }
  const registrations = vi.spyOn(runtime.slots, 'register')
  const fixedConfig = syncedConfig<ConversationConfig>({ busyEnter: 'queue', maxConcurrentFileUploads: 2 })
  const showStartPages = createSnapshotStore(configuration.showStartPages)
  const feature = await runtime.mount({ inject: [...inject], apply }, {
    busyEnter: fixedConfig.busyEnter,
    maxConcurrentFileUploads: fixedConfig.maxConcurrentFileUploads,
    showStartPages: {
      get: showStartPages.getSnapshot, getSnapshot: showStartPages.getSnapshot, subscribe: showStartPages.subscribe,
    },
  })
  const view = runtime.renderRoot()
  const registrationDisposer = (name: string, key: string): (() => void) => {
    const index = registrations.mock.calls.findIndex(([entry]) =>
      entry.name === name && ('key' in entry ? entry.key : 'id' in entry ? entry.id : undefined) === key)
    const result = index < 0 ? undefined : registrations.mock.results[index]
    if (result?.type !== 'return' || typeof result.value !== 'function') {
      throw new Error(`missing registration for ${name}:${key}`)
    }
    return result.value as () => void
  }
  return { runtime, feature, view, errors, registrationDisposer, openWorkspace, showStartPages }
}

describe('start-page navigation from the assembled sidebar', () => {
  it('places Overview first and Automations last', async () => {
    const b = await startPagesBench()
    const nav = b.view.getByRole('button', { name: 'Automations' }).closest('nav')!
    const labels = ['总览', ...START_PAGE_LOCALES[0][1].slice(0, 4)]
    expect(within(nav).getAllByRole('button').map(button => button.getAttribute('aria-label')))
      .toEqual([...labels, 'Automations'])
    for (const label of labels) expect(b.view.getAllByRole('button', { name: label })).toHaveLength(1)
    expect(b.runtime.slots.entries('conversation.hero.navigation')).toHaveLength(0)
  })

  it('starts a new NPC from the selected runtime environment in Overview', async () => {
    const b = await startPagesBench()
    fireEvent.click(b.view.getByRole('button', { name: '总览' }))
    expect(b.view.getByRole('heading', { name: '总览', level: 1 })).toBeTruthy()
    expect(b.view.getByText('/proj')).toBeTruthy()
    expect(b.runtime.ctx.uiWorkspace.startSession).not.toHaveBeenCalled()
    fireEvent.click(b.view.getByRole('button', { name: '在“Proj”中新建 NPC' }))
    expect(b.runtime.ctx.uiWorkspace.startSession).toHaveBeenCalledExactlyOnceWith('w1')
  })

  it.each(START_PAGE_KEYS)('opens %s and returns without changing the Session or its draft', async (key) => {
    const b = await startPagesBench()
    const index = START_PAGE_KEYS.indexOf(key)
    const label = START_PAGE_LOCALES[0][1][index]!
    const input = b.runtime.ctx.conversation.input.for(b.runtime.sessions.scope(SID)!)
    const ids = b.runtime.sessions.list.getSnapshot().ids
    act(() => { input.setDraft('Keep this draft') })
    expect(b.runtime.slots.entries('main').map(entry => entry.options.key)).toEqual(['conversation', ...NAVIGATION_KEYS])
    fireEvent.click(b.view.getByRole('button', { name: label }))
    expect(b.runtime.ctx.layout.panelInfo.getSnapshot()).toEqual({ activePanelId: key })
    const title = b.view.getByRole('heading', { name: label, level: 1 })
    expect(title.parentElement?.textContent).toBe(`${label}返回`)
    expect(within(title.parentElement!).getAllByRole('button')).toHaveLength(1)
    expect(b.view.queryByRole('textbox')).toBeNull()
    fireEvent.click(b.view.getByRole('button', { name: '返回' }))
    expect(b.runtime.ctx.layout.panelInfo.getSnapshot()).toEqual({ activePanelId: null })
    expect(b.view.container.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session')).toBe(SID)
    expect(b.runtime.ctx.conversation.input.for(b.runtime.sessions.scope(SID)!)).toBe(input)
    expect(input.state.getSnapshot().draft).toBe('Keep this draft')
    expect(b.view.getByRole('textbox').textContent).toBe('Keep this draft')
    expect(b.runtime.sessions.list.getSnapshot().ids).toBe(ids)
    expect(b.runtime.sessions.list.getSnapshot().byId[SID]?.retainedBy.mainView).toBe(1)
    expect(b.openWorkspace).not.toHaveBeenCalled()
    expect(b.errors).not.toHaveBeenCalled()
  })

  it.each(START_PAGE_LOCALES)('localizes all entry, title, and Back labels in %s', async (locale, labels) => {
    const b = await startPagesBench()
    act(() => { b.runtime.ctx.locale.setLocale(locale) })
    for (const [index, key] of START_PAGE_KEYS.entries()) {
      const label = labels[index]!
      fireEvent.click(b.view.getByRole('button', { name: label }))
      expect(b.runtime.ctx.layout.panelInfo.getSnapshot().activePanelId).toBe(key)
      expect(b.view.getByRole('heading', { name: label, level: 1 }).parentElement?.textContent).toBe(`${label}${labels[4]}`)
      fireEvent.click(b.view.getByRole('button', { name: labels[4] }))
      expect(b.runtime.ctx.layout.panelInfo.getSnapshot().activePanelId).toBeNull()
    }
    expect(b.errors).not.toHaveBeenCalled()
  })

  it.each([{}, { showStartPages: false }])('keeps the default and disabled configuration free of pages and buttons: %j', async (config) => {
    const b = await startPagesBench(config)
    expect(b.runtime.slots.entries('main').map(entry => entry.options.key)).toEqual(['conversation'])
    expect(b.runtime.slots.entries('sidebar.panellist').map(entry => entry.options.id)).toEqual(['schedules'])
    for (const label of ['总览', ...START_PAGE_LOCALES[0][1].slice(0, 4)]) {
      expect(b.view.queryByRole('button', { name: label })).toBeNull()
    }
    expect(b.view.getByRole('heading', { name: '新建 NPC', level: 1 }).textContent).toBe('新建 NPC')
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('unregisters an active page when the synced opt-in is disabled and can enable it again', async () => {
    const b = await startPagesBench({ showStartPages: false })
    const input = b.runtime.ctx.conversation.input.for(b.runtime.sessions.scope(SID)!)
    act(() => { input.setDraft('Keep the draft while toggling') })
    act(() => { b.showStartPages.set(true) })
    await b.runtime.flush()
    expect(b.runtime.slots.entries('main').map(entry => entry.options.key)).toEqual(['conversation', ...NAVIGATION_KEYS])
    fireEvent.click(b.view.getByRole('button', { name: '部署' }))
    act(() => { b.showStartPages.set(false) })
    await b.runtime.flush()
    expect(b.runtime.slots.entries('main').map(entry => entry.options.key)).toEqual(['conversation'])
    expect(b.runtime.slots.entries('sidebar.panellist').map(entry => entry.options.id)).toEqual(['schedules'])
    expect(b.runtime.ctx.layout.panelInfo.getSnapshot().activePanelId).toBeNull()
    expect(b.view.queryByRole('button', { name: '部署' })).toBeNull()
    expect(b.view.getByRole('textbox').textContent).toBe('Keep the draft while toggling')
    act(() => { b.showStartPages.set(true) })
    await b.runtime.flush()
    expect(b.runtime.slots.entries('main')).toHaveLength(6)
    expect(b.runtime.slots.entries('sidebar.panellist')).toHaveLength(6)
    expect(b.view.getByRole('button', { name: 'NPC管理' })).toBeTruthy()
    expect(input.state.getSnapshot().draft).toBe('Keep the draft while toggling')
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('opens a sidebar page without creating a Session when none is selected', async () => {
    const b = await startPagesBench(undefined, { noSession: true })
    fireEvent.click(b.view.getByRole('button', { name: '游戏接入' }))
    expect(b.view.getByRole('heading', { name: '游戏接入' })).toBeTruthy()
    fireEvent.click(b.view.getByRole('button', { name: '返回' }))
    expect(b.runtime.sessions.list.getSnapshot().ids).toEqual([])
    expect(b.view.getByRole('heading', { name: '新建 NPC', level: 1 }).textContent).toBe('新建 NPC')
    expect(b.openWorkspace).not.toHaveBeenCalled()
  })

  it('withholds an entry when its main-panel registration is removed', async () => {
    const b = await startPagesBench()
    const removePage = b.registrationDisposer('main', 'npc-management')
    act(removePage)
    await b.runtime.flush()
    expect(b.view.queryByRole('button', { name: 'NPC管理' })).toBeNull()
    expect(b.view.getByRole('button', { name: '游戏接入' })).toBeTruthy()
    expect(b.runtime.ctx.layout.panelInfo.getSnapshot().activePanelId).toBeNull()
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('has no fallback button when a sidebar registration is removed', async () => {
    const b = await startPagesBench()
    act(b.registrationDisposer('sidebar.panellist', 'npc-management'))
    await b.runtime.flush()
    expect(b.view.queryByRole('button', { name: 'NPC管理' })).toBeNull()
    expect(b.view.getByRole('button', { name: '游戏接入' })).toBeTruthy()
    expect(b.view.getByRole('heading', { name: '新建 NPC', level: 1 }).textContent).toBe('新建 NPC')
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('waits for the layout service without installing unavailable navigation controls', async () => {
    const b = await startPagesBench(undefined, { withoutLayout: true })
    expect(b.runtime.slots.entries('main').map(entry => entry.options.key)).toEqual(['conversation'])
    expect(b.runtime.slots.entries('sidebar.panellist')).toHaveLength(0)
    expect(b.view.queryByRole('button', { name: 'NPC管理' })).toBeNull()
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('unloads all registrations and lets the existing layout retention return an active page to safe main', async () => {
    const b = await startPagesBench()
    const layout = b.runtime.ctx.layout
    fireEvent.click(b.view.getByRole('button', { name: '部署' }))
    expect(layout.panelInfo.getSnapshot().activePanelId).toBe('deployment')
    await b.feature.dispose()
    await b.runtime.flush()
    expect(b.runtime.slots.entries('main')).toHaveLength(0)
    expect(b.runtime.slots.entries('sidebar.panellist').map(entry => entry.options.id)).toEqual(['schedules'])
    expect(b.runtime.slots.spec('conversation.hero.navigation')).toBeUndefined()
    expect(layout.panelInfo.getSnapshot()).toEqual({ activePanelId: null })
    expect(b.runtime.ctx.layout).toBe(layout)
    expect(b.errors).not.toHaveBeenCalled()
  })

  it('keeps the sidebar entries available in an active Session and preserves its editor', async () => {
    const b = await startPagesBench()
    const editor = b.view.getByRole('textbox')
    expect(b.view.getByRole('button', { name: 'NPC管理' })).toBeTruthy()
    await b.runtime.sessions.updateSessionSnapshot(SID, state => { state.blank = false })
    expect(b.view.getByRole('button', { name: 'NPC管理' })).toBeTruthy()
    expect(b.view.getByRole('textbox')).toBe(editor)
  })

  it.each([
    { variant: 'embedded', phase: 'hero', hero: true },
    { variant: 'main', phase: 'hero', hero: true, headline: 'Custom welcome' },
    { variant: 'main', phase: 'active', hero: false },
    { variant: 'main', phase: 'settling', hero: true },
    { variant: 'main', phase: 'hero', hero: true, subagent: true },
  ] as const)('keeps navigation out of an excluded Factory occurrence: %j', async (occurrence) => {
    const b = await startPagesBench()
    const child = 'child-1' as SessionId
    await b.runtime.sessions.add({ id: child, snapshot: {
      blank: true,
      ...('subagent' in occurrence ? { subagent: {
        address: { parentSessionId: SID, childSessionId: child, mode: 'continuable' as const },
      } } : {}),
    } })
    const reference = b.runtime.sessions.retain(child)
    onTestFinished(() => { reference.release() })
    const input: ConversationContentInputProps = {
      variant: occurrence.variant, phase: occurrence.phase, hero: occurrence.hero,
      ...('headline' in occurrence ? { headline: occurrence.headline } : {}),
      onWorkspaceSelected: async () => {},
    }
    b.runtime.slots.register({
      name: 'shell.bottom', children: { 'start-occurrence': { kind: 'single', scope: 'session' } },
    }, ({ renderSlot, SessionProvider }: PropsRenderSlots<'start-occurrence'>) => (
      <SessionProvider session={reference}>{renderSlot('start-occurrence', {})}</SessionProvider>
    ))
    b.runtime.slots.register({ name: 'start-occurrence' }, ({ renderFactorySlot }: PropsRenderFactories) => (
      renderFactorySlot('conversation.content', input)
    ))
    await b.runtime.flush()
    const bottom = b.view.container.querySelector<HTMLElement>('[data-shell-bottom]')!
    for (const label of ['总览', ...START_PAGE_LOCALES[0][1].slice(0, 4)]) {
      expect(within(bottom).queryByRole('button', { name: label })).toBeNull()
    }
    expect(bottom.querySelector('[data-conversation-content]')).not.toBeNull()
    expect(b.view.getByRole('button', { name: 'NPC管理' })).toBeTruthy()
    expect(b.errors).not.toHaveBeenCalled()
  })
})

describe('resident composer', () => {
  it('renders the locked view state while no session exists at all', async () => {
    const runtime = await SlotTestRuntime.create()
    provideWorkspaceNavigation(runtime)
    runtime.ctx.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
    const locale = new LocaleRuntime(runtime.ctx)
    runtime.ctx.provide('locale', locale)
    runtime.slots.installLocale(locale)
    runtime.ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
    await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
    await runtime.root.declare(LAYOUT_CHILDREN, AppRoot)
    await runtime.mount({ inject: [...inject], apply }, syncedConfig({ busyEnter: 'queue', maxConcurrentFileUploads: 2 }))
    runtime.slots.register({ name: 'conversation.hero.workspace' }, WorkspaceProbe)
    const view = runtime.renderRoot()
    const textarea = view.container.querySelector<HTMLDivElement>('[data-composer-input]')
    expect(textarea).not.toBeNull()
    expect(textarea!.getAttribute('aria-disabled')).not.toBe('true')
    expect(textarea!.getAttribute('contenteditable')).not.toBe('true')
    expect(textarea!.getAttribute('aria-haspopup')).toBe('menu')
    expect(view.getByTestId('workspace-probe').textContent).toBe('false:0')
    fireEvent.click(textarea!)
    expect(view.getByTestId('workspace-probe').textContent).toBe('true:0')
    expect(textarea!.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(view.getByRole('button', { name: '选择 NPC 运行环境' }))
    fireEvent.keyDown(textarea!, { key: 'Enter' })
    expect(view.getByTestId('workspace-probe').textContent).toBe('true:0')
    expect(view.getByRole('button', { name: '选择 NPC 运行环境' })).toBeTruthy()
    await runtime.dispose()
  })

  it('keeps the complete Hero tree mounted when the first Workspace session appears', async () => {
    const runtime = await SlotTestRuntime.create()
    const openSession = provideWorkspaceNavigation(runtime)
    runtime.ctx.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
    const locale = new LocaleRuntime(runtime.ctx)
    runtime.ctx.provide('locale', locale)
    runtime.slots.installLocale(locale)
    runtime.ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
    await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
    await runtime.workspaces.update((draft) => {
      draft.items = [{ workspaceId: 'w1', title: 'Proj', path: '/proj', sessionIds: [SID] }] as never
    })
    await runtime.root.declare(LAYOUT_CHILDREN, AppRoot)
    await runtime.mount({ inject: [...inject], apply }, syncedConfig({ busyEnter: 'queue', maxConcurrentFileUploads: 2 }))
    runtime.slots.register({ name: 'conversation.hero.workspace' }, WorkspaceProbe)
    const view = runtime.renderRoot()

    const root = view.container.querySelector('[data-phase="hero"]')!
    const scrollBody = view.container.querySelector('[data-conversation-scroll]')!
    const composerSeat = view.container.querySelector('[data-composer-seat]')!
    const textarea = view.container.querySelector<HTMLDivElement>('[data-composer-input]')!
    const workspaceChip = view.getByRole('button', { name: '选择 NPC 运行环境' })
    const workspaceProbe = view.getByTestId('workspace-probe')
    expect(textarea.getAttribute('aria-disabled')).not.toBe('true')
    expect(textarea.getAttribute('contenteditable')).not.toBe('true')

    fireEvent.click(workspaceChip)
    fireEvent.click(workspaceProbe)
    expect(workspaceProbe.textContent).toBe('true:1')

    await runtime.sessions.add({
      id: SID,
      summary: { title: 'S', displayTitle: 'S', cwd: '/proj', blank: true },
      snapshot: { blank: true },
    })
    openSession(SID)
    await runtime.flush()

    expect(view.container.querySelector('[data-phase="hero"]')).toBe(root)
    expect(view.container.querySelector('[data-conversation-scroll]')).toBe(scrollBody)
    expect(view.container.querySelector('[data-composer-seat]')).toBe(composerSeat)
    expect(view.container.querySelector<HTMLDivElement>('[data-composer-input]')).toBe(textarea)
    expect(view.getByRole('button', { name: '选择 NPC 运行环境' })).toBe(workspaceChip)
    expect(view.getByTestId('workspace-probe')).toBe(workspaceProbe)
    expect(workspaceProbe.textContent).toBe('true:1')
    expect(textarea.getAttribute('aria-disabled')).not.toBe('true')
    expect(textarea.getAttribute('contenteditable')).toBe('true')
    await runtime.dispose()
  })

  it('the textarea survives the blank→active conversion as the same DOM node', async () => {
    const runtime = await bench({ blank: true })
    await runtime.workspaces.update((draft) => {
      draft.items = [{ workspaceId: 'w1', title: 'Proj', path: '/proj', sessionIds: [SID] }] as never
    })
    const view = runtime.renderRoot()
    const hero = view.container.querySelector<HTMLDivElement>('[data-composer-input]')
    expect(hero).not.toBeNull()
    expect(hero!.getAttribute('aria-disabled')).not.toBe('true')

    await runtime.sessions.updateSessionSnapshot(SID, (draft) => {
      draft.blank = false
    })
    expect(view.container.querySelector<HTMLDivElement>('[data-composer-input]')).toBe(hero)
    await runtime.dispose()
  })
})

describe('prompt rejection through the assembled composer', () => {
  it('renders the promptError alert strip and keeps the draft in the machine', async () => {
    const runtime = await SlotTestRuntime.create()
    const openSession = provideWorkspaceNavigation(runtime)
    runtime.ctx.provide('configForms', { developerTools: { enabled: createSnapshotStore(true) }, get: () => stubConfigForm().scope } as never)
    const locale = new LocaleRuntime(runtime.ctx)
    runtime.ctx.provide('locale', locale)
    runtime.slots.installLocale(locale)
    runtime.ctx.provide('shortcuts', { catalog: createSnapshotStore([]) })
    await runtime.mount({ inject: [...injectMenus], apply: applyMenus }, syncedConfig({ resolutionTimeoutMs: 1000 }))
    const prompt = vi.fn<ISession['prompt']>(async () => ({
      ok: false,
      error: new RemoteError('session/agent-busy', 'prompt rejected before acceptance', { reason: 'busy' }),
    }))
    await runtime.sessions.add({
      id: SID,
      summary: { title: 'S', displayTitle: 'S', cwd: '/proj' },
      session: { prompt, loadOlder: vi.fn<ISession['loadOlder']>() },
    })
    openSession(SID)
    await runtime.root.declare(LAYOUT_CHILDREN, AppRoot)
    await runtime.mount({ inject: [...inject], apply }, syncedConfig({ busyEnter: 'queue', maxConcurrentFileUploads: 2 }))
    const view = runtime.renderRoot()

    const composer = view.container.querySelector<HTMLDivElement>('[data-composer-input]')!
    // Write through the assembled input resolver (contenteditable change
    // events carry no value; the resolver is the public draft write path).
    const conversation = runtime.ctx.get('conversation') as { input: unknown }
    const shell = (conversation.input as InputHub).shell(SID)
    act(() => { shell.setDraft('do not lose this') })
    fireEvent.keyDown(composer, { key: 'Enter' })
    await waitFor(() => { expect(prompt).toHaveBeenCalledOnce() })

    await runtime.sessions.updateSessionSnapshot(SID, (draft) => {
      draft.promptError = {
        op: 'send',
        error: new RemoteError('session/agent-busy', 'prompt rejected before acceptance', { reason: 'busy' }),
      }
    })
    const alert = await view.findByRole('alert')
    expect(alert.textContent).toContain('prompt rejected before acceptance (session/agent-busy)')
    await waitFor(() => {
      expect(shell.snapshot.draft).toBe('do not lose this')
    })
    await runtime.dispose()
  })
})

describe('title projection across assembled surfaces', () => {
  it('one summary update re-labels the current-session crumb', async () => {
    const runtime = await bench()
    const view = runtime.renderRoot()
    const hierarchy = view.getByRole('navigation', { name: '会话层级' })
    expect(within(hierarchy).getByText('S').tagName).toBe('SPAN')

    await runtime.sessions.updateSummary(SID, { displayTitle: '修订标题', title: '修订标题' })
    await waitFor(() => {
      expect(within(hierarchy).getByText('修订标题').tagName).toBe('SPAN')
    })
    expect(within(hierarchy).queryByText('S')).toBeNull()
    await runtime.dispose()
  })
})
