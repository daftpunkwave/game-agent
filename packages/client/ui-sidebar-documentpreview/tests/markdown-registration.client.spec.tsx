// @vitest-environment jsdom
/** Markdown metadata, deferred slot registration, localization, and unload through the real renderer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, waitFor } from '@testing-library/react'
import type { Context } from '@game-agent/kernel'
import type { ClientRemote } from '@game-agent/api-remotes/client'
import { apply as resourcesApply, inject as resourcesInject } from '@game-agent/client-resources/src/client/index.ts'
import { SlotTestRuntime } from '@game-agent/client-test-runtime'
import { LocaleRuntime } from '@game-agent/client-locale/client'
import type { UseSidebarRightTabInfo } from '@game-agent/client-ui-sidebar-right/client'
import type { SessionId } from '@game-agent/session/types'
import { DocumentPreviewRegistry } from '../src/client/document/registry.ts'
import { documentTabInfoFactory } from '../src/client/document/contract.ts'
import { apply, MARKDOWN_BODY_ID, markdownDefinition } from '../src/client/markdown/index.ts'
import { MarkdownBody, type MarkdownBodyInjected } from '../src/client/markdown/MarkdownBody.tsx'
import { brandString } from '@game-agent/brand'

const runtimes: SlotTestRuntime[] = []
let createDescriptor: PropertyDescriptor | undefined
let revokeDescriptor: PropertyDescriptor | undefined
const create = vi.fn<(blob: Blob) => string>()
const revoke = vi.fn<(url: string) => void>()

beforeEach(() => {
  createDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
  revokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
  create.mockReset().mockImplementation(() => `blob:https://preview.invalid/${create.mock.calls.length}`)
  revoke.mockReset()
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke })
})

afterEach(async () => {
  try {
    for (const runtime of runtimes.splice(0)) await runtime.dispose()
  } finally {
    if (createDescriptor === undefined) Reflect.deleteProperty(URL, 'createObjectURL')
    else Object.defineProperty(URL, 'createObjectURL', createDescriptor)
    if (revokeDescriptor === undefined) Reflect.deleteProperty(URL, 'revokeObjectURL')
    else Object.defineProperty(URL, 'revokeObjectURL', revokeDescriptor)
    vi.restoreAllMocks()
  }
})

describe('Markdown implementation registration', () => {
  it('declares builtin paged Markdown for both suffixes without consuming source wrap', () => {
    let title = 'Markdown'
    const definition = markdownDefinition(() => title)
    expect(definition).toMatchObject({
      id: MARKDOWN_BODY_ID, extensions: ['md', 'markdown'], priority: 'builtin', loading: 'text-pages', wrap: false,
    })
    expect(definition.title()).toBe('Markdown')
    title = 'Localized Markdown'
    expect(definition.title()).toBe(title)
    const registry = new DocumentPreviewRegistry()
    const unregister = registry.register(definition)
    for (const path of ['notes.md', 'NOTES.MD', 'notes.markdown']) expect(registry.candidates(path)).toEqual([definition])
    expect(registry.candidates('notes.txt')).toEqual([])
    unregister()
    expect(registry.getSnapshot()).toEqual([])
  })

  it('injects an image reader that forwards the base file, workspace confinement, byte cap, and cancellation', async () => {
    const result = { ok: false, error: {
      code: 'workspace-file/outside-workspace', message: 'Outside workspace', details: { path: '../../secret.png' },
    } } as const
    const readBytes = vi.fn().mockResolvedValue(result)
    const register = vi.fn<(options: { inject: () => MarkdownBodyInjected }, component: typeof MarkdownBody) => () => void>(() => () => {})
    let activate: (() => unknown) | undefined
    const ctx = {
      locale: { bind: () => () => 'Markdown', register: () => () => {} },
      documentPreviews: { register: () => () => {} },
      slots: {
        inject: (_name: string, callback: () => unknown) => { activate = callback; return () => {} },
        register,
      },
      effect: (callback: () => unknown) => callback(),
      remote: { workspaceFiles: { readBytes } },
    } as unknown as Context
    apply(ctx)
    expect(register).not.toHaveBeenCalled()
    expect(readBytes).not.toHaveBeenCalled()
    activate!()
    expect(register.mock.calls[0]?.[1]).toBe(MarkdownBody)
    const options = register.mock.calls[0]![0] as { inject: () => MarkdownBodyInjected }
    const injected = options.inject()
    const file = { sessionId: brandString<SessionId>('image-read'), path: 'docs/notes.md' }
    const signal = new AbortController().signal
    expect(await injected.readImage(file, '../../secret.png', signal)).toBe(result)
    expect(readBytes).toHaveBeenCalledExactlyOnceWith('image-read', '../../secret.png', {
      baseFile: 'docs/notes.md', workspaceOnly: true, range: { length: 2 * 1024 * 1024 },
    }, signal)
  })

  it('waits for the document slot, renders with its locale, and releases every contribution on unload', async () => {
    const runtime = await SlotTestRuntime.create()
    runtimes.push(runtime)
    const previews = new DocumentPreviewRegistry()
    runtime.ctx.provide('documentPreviews', previews)
    const locale = new LocaleRuntime(runtime.ctx)
    runtime.ctx.provide('locale', locale)
    runtime.slots.installLocale(locale)
    locale.setLocale('en')
    const sessionId = brandString<SessionId>('markdown-registration')
    await runtime.sessions.add({ id: sessionId })
    const reference = runtime.sessions.retainFor(runtime.ctx, sessionId)
    await reference.ready
    await runtime.mount({ inject: [...resourcesInject], apply: resourcesApply })
    runtime.ctx.effect(() => runtime.ctx.resources.register({
      protocol: 'file',
      open: async function* () {
        yield { ok: true as const, value: { absolutePath: '/work/guide/notes.md', version: 'v1' } }
      },
    }))
    const readBytes = vi.fn<ClientRemote['workspaceFiles']['readBytes']>().mockResolvedValue({ ok: true, value: {
      absolutePath: '/work/guide/images/a.png', version: 'image-v1', offset: 0, eof: true,
      data: new Uint8Array([1, 2, 3]), bytes: 3,
    } })
    runtime.remote.provideNamespaces({ workspaceFiles: { readBytes } })
    const feature = await runtime.mount({ inject: ['slots', 'locale', 'documentPreviews', 'remote'], apply })
    expect(previews.getSnapshot().map(definition => definition.id)).toEqual([MARKDOWN_BODY_ID])
    const tab = { signal: new AbortController().signal }
    Object.defineProperty(tab, 'actions', { get: () => { throw new Error('Markdown rendering does not need tab actions') } })
    const useTabInfo = vi.fn<UseSidebarRightTabInfo>(() => ({ tab }) as ReturnType<UseSidebarRightTabInfo>)
    await runtime.root.declare({
      'sidebar.right.tab.document': {
        kind: 'keyed', scope: 'session', inject: { hooks: { tabInfo: documentTabInfoFactory } },
      },
    }, ({ renderSlot, SessionProvider }) => (
      <SessionProvider session={reference}>
        {renderSlot('sidebar.right.tab.document', {
          resourceAddress: 'game-agent-resource://file/session/markdown-registration/notes.md',
          content: { kind: 'text', text: '# Notes\n\n```ts\nconst value = 1\n```\n\n![diagram](images/a.png)', pages: [], eof: true },
          wrap: false,
          scrollportRef: vi.fn(),
          addResource: vi.fn(), setResources: vi.fn(),
        }, {
          entryKey: MARKDOWN_BODY_ID,
          hookContext: useTabInfo,
          fallback: <span data-missing-markdown />,
        })}
      </SessionProvider>
    ))
    const view = runtime.renderRoot()
    expect(view.getByRole('heading', { name: 'Notes' })).toBeDefined()
    expect(view.getByRole('button', { name: 'Copy' })).toBeDefined()
    await waitFor(() => {
      expect(view.getByAltText('diagram').getAttribute('src')).toBe('blob:https://preview.invalid/1')
    })
    expect(create.mock.calls[0]?.[0].type).toBe('image/png')
    expect(runtime.slots.entries('sidebar.right.tab.document')).toHaveLength(1)
    const t = locale.bind('documentMarkdown')
    await act(async () => { locale.setLocale('zh') })
    expect(locale.bind('documentMarkdown')).toBe(t)
    expect(view.getByRole('button', { name: '复制' })).toBeDefined()
    expect(useTabInfo).toHaveBeenCalled()

    await feature.dispose()
    expect(revoke).toHaveBeenCalledWith('blob:https://preview.invalid/1')
    expect(readBytes.mock.calls[0]?.[3]?.aborted).toBe(true)
    expect(previews.getSnapshot()).toEqual([])
    expect(runtime.slots.entries('sidebar.right.tab.document')).toEqual([])
    expect(view.container.querySelector('[data-missing-markdown]')).not.toBeNull()
    expect(t('code.copy')).toBe('code.copy')
    await runtime.mount({ inject: ['slots', 'locale', 'documentPreviews', 'remote'], apply })
    expect(previews.getSnapshot()).toHaveLength(1)
    expect(view.getByRole('button', { name: '复制' })).toBeDefined()
  })
})
