// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { allowAllAccess, contextMenuHook } from '@game-agent/client-test-runtime'
import { createClientTest, webApp } from '@game-agent/client-test-runtime/src/assembly/index.ts'
import type { GlobalStandardProps } from '@game-agent/client-ui-slots'
import { PluginsSection, type PluginItem, type PluginsSectionComponentProps } from '../src/client/PluginsSection.tsx'
import { pluginItemsSource } from '../src/client/plugin-items.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const clientIt = createClientTest({ roster: webApp })
/** The whole roster's first boot pays the cold module transform of every plugin package. */
const COLD_BOOT_TIMEOUT_MS = process.platform === 'win32' ? 240_000 : 60_000

const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const unusedHook = (() => { throw new Error('unused by the Plugins section') }) as never
const kit = {
  useSessions: unusedHook, useSessionStatus: unusedHook, usePanelInfo: unusedHook, useSessionRetainInfo: () => undefined,
  useResource, useWorkspaces: unusedHook, ...allowAllAccess, useContextMenu: contextMenuHook(),
}
const t = ((key: string, params?: Record<string, unknown>) =>
  (en as Record<string, string>)[key]?.replace('{name}', String(params?.name ?? '')) ?? key) as PluginsSectionComponentProps['t']

/**
 * Mount the section over an entry list the test can replace; each entry renders `<id>:<view>`, so the test reads
 * which view of which entry the section asked for.
 */
function mount(initial: readonly PluginItem[]) {
  let items = initial
  const useItems = (select => select(items)) as PluginsSectionComponentProps['useItems']
  const renderSlot = vi.fn((_name: string, owner: { view: string }, options?: { only?: string }): ReactNode =>
    <span data-testid="entry">{`${options?.only ?? '*'}:${owner.view}`}</span>) as unknown as PluginsSectionComponentProps['renderSlot']
  const props = (): PluginsSectionComponentProps => ({ ...kit, renderSlot, useItems, t, close: vi.fn() } as PluginsSectionComponentProps)
  const view = render(<PluginsSection {...props()} />)
  return {
    view,
    renderSlot,
    replace(next: readonly PluginItem[]) {
      items = next
      view.rerender(<PluginsSection {...props()} />)
    },
  }
}

describe('PluginsSection', () => {
  it('lists one card per entry with its summary, opens its page, and returns to the list', () => {
    const { renderSlot } = mount([{ id: 'shell', label: 'Shell' }, { id: 'agent-loop', label: 'Agent loop' }])
    const cards = screen.getAllByRole('listitem')
    expect(cards.map(card => card.getAttribute('data-plugin-item'))).toEqual(['shell', 'agent-loop'])
    expect(screen.getAllByTestId('entry').map(entry => entry.textContent)).toEqual(['shell:summary', 'agent-loop:summary'])
    const open = screen.getByRole('button', { name: 'Open Agent loop' })
    // The one-liner describes the card's button without being part of its name.
    expect(document.getElementById(open.getAttribute('aria-describedby')!)?.textContent).toBe('agent-loop:summary')

    fireEvent.click(open)
    expect(screen.queryAllByRole('listitem')).toEqual([])
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Agent loop')
    expect(screen.getAllByTestId('entry').map(entry => entry.textContent)).toEqual(['agent-loop:summary', 'agent-loop:page'])
    expect(vi.mocked(renderSlot).mock.calls.at(-1)).toEqual(['plugins.item', { view: 'page' }, { only: 'agent-loop' }])

    fireEvent.click(screen.getByRole('button', { name: en['plugins.back'] }))
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('falls back to the list when the open entry unregisters, and says so when nothing is listed', () => {
    const section = mount([{ id: 'shell', label: 'Shell' }])
    fireEvent.click(screen.getByRole('button', { name: 'Open Shell' }))
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Shell')
    act(() => { section.replace([]) })
    expect(screen.queryByRole('heading', { level: 3 })).toBeNull()
    expect(screen.getByText(en['plugins.empty'])).toBeTruthy()
  })
})

describe('pluginItemsSource', () => {
  clientIt('projects plugins.item entries in card order with locale-following labels and stable snapshots', async ({ start }) => {
    const c = await start()
    const source = pluginItemsSource(c.ctx)
    const listener = vi.fn()
    const off = source.subscribe(listener)
    let label = 'Later'
    const disposers = [
      c.ctx.slots.register({ name: 'plugins.item', id: 'later', order: 40, label: () => label } as never, () => null),
      c.ctx.slots.register({ name: 'plugins.item', id: 'first', order: 1, label: 'First' } as never, () => null),
    ]
    // Ledger notifications are batched to the next microtask.
    await Promise.resolve()
    expect(listener).toHaveBeenCalled()
    const items = source.getSnapshot()
    expect(items.filter(item => item.id === 'first' || item.id === 'later')).toEqual([
      { id: 'first', label: 'First' }, { id: 'later', label: 'Later' },
    ])
    // Snapshot identity holds until the ledger or the locale moves.
    expect(source.getSnapshot()).toBe(items)
    // A locale revision (here a dictionary registration) re-reads the label thunks.
    label = 'Renamed'
    const offDictionary = c.ctx.locale.register('plugins-section-test', 'en', { title: 'Title' })
    expect(source.getSnapshot()).not.toBe(items)
    expect(source.getSnapshot().find(item => item.id === 'later')?.label).toBe('Renamed')
    offDictionary()
    for (const dispose of disposers) dispose()
    off()
  }, COLD_BOOT_TIMEOUT_MS)

  clientIt('is declared by the Plugins section of the settings shell', async ({ start }) => {
    const c = await start()
    expect(c.ctx.slots.spec('plugins.item')).toEqual({ kind: 'list', scope: 'root' })
    const section = c.ctx.slots.entries('settings.section').find(entry => entry.options.id === 'plugins')!
    expect(section.component).toBe(PluginsSection)
    expect(section.options.order).toBe(15)
  }, COLD_BOOT_TIMEOUT_MS)
})
