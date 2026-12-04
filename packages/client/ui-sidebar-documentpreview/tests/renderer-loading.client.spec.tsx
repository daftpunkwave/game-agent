// @vitest-environment jsdom
/** Renderer-owned loads retain displayed versions and retire work on reload, replacement, and close. */
import { useEffect, useState } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { OwnerOf } from '@game-agent/client-ui-slots'
import type { DocumentPreviewDefinition } from '../src/client/document/registry.ts'
import type { DocumentBodyOwner, DocumentContent } from '../src/client/document/contract.ts'
import { TextPreview, type TextPreviewProps } from '../src/client/TextPreview.tsx'
import { rig, TAB_ID, byteResult, settle } from './fixtures.client.ts'

afterEach(cleanup)

it('lets an extension renderer load content, report its version, and reload through the shared toolbar', async () => {
  const h = rig()
  const custom: DocumentPreviewDefinition = {
    id: 'custom-viewer', extensions: ['md'], binaryExtensions: ['md'], title: () => 'Custom', loading: 'renderer',
  }
  const initialRead = Promise.withResolvers<{ text: string; version: string }>()
  const reloadedRead = Promise.withResolvers<{ text: string; version: string }>()
  const read = vi.fn<(signal: AbortSignal) => Promise<{ text: string; version: string }>>()
    .mockReturnValueOnce(initialRead.promise)
    .mockReturnValueOnce(reloadedRead.promise)
  onTestFinished(async () => {
    initialRead.resolve({ text: '', version: 'v1' })
    reloadedRead.resolve({ text: '', version: 'v2' })
    await Promise.all([initialRead.promise, reloadedRead.promise])
  })
  function CustomBody({ content }: { content: DocumentContent }) {
    const [file, setFile] = useState<{ text: string; version: string; revision: number }>()
    const request = content.kind === 'renderer' ? content : undefined
    const revision = request?.revision
    const displayed = file?.revision === revision ? file : undefined
    useEffect(() => {
      if (revision === undefined) return
      const controller = new AbortController()
      void read(controller.signal).then((file) => {
        if (controller.signal.aborted) return
        setFile({ ...file, revision })
      })
      return () => { controller.abort() }
    }, [revision])
    useEffect(() => { if (displayed !== undefined) request?.loaded(displayed.version) }, [displayed, request?.loaded])
    return <p>{displayed?.text ?? 'Loading custom content'}</p>
  }
  const renderSlot: TextPreviewProps['renderSlot'] = (name: string, input: unknown) => {
    if (name !== 'sidebar.right.tab.document') return null
    const owner = input as OwnerOf<'sidebar.right.tab.document'>
    return <CustomBody content={owner.content} />
  }
  const useDocumentPreviews: TextPreviewProps['useDocumentPreviews'] = selector => selector([custom])
  const view = render(<TextPreview {...h.props()} renderSlot={renderSlot} useDocumentPreviews={useDocumentPreviews} />)
  expect(read).toHaveBeenCalledTimes(1)
  expect(screen.getByText('Loading custom content')).toBeTruthy()
  expect(h.instance.getSnapshot().byTab[TAB_ID]?.version).toBeUndefined()
  await act(async () => { initialRead.resolve({ text: 'Custom content v1', version: 'v1' }) })
  expect(screen.getByText('Custom content v1')).toBeTruthy()
  expect(h.instance.getSnapshot().byTab[TAB_ID]?.version).toBe('v1')
  act(() => { h.instance.actions.toggledAutoRefresh(TAB_ID) })
  h.setVersion('v2')
  view.rerender(<TextPreview {...h.props()} renderSlot={renderSlot} useDocumentPreviews={useDocumentPreviews} />)
  expect(screen.getByText('changed')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'reloadNow' }))
  expect(read.mock.calls[0]?.[0].aborted).toBe(true)
  expect(screen.getByText('Loading custom content')).toBeTruthy()
  await act(async () => { reloadedRead.resolve({ text: 'Custom content v2', version: 'v2' }) })
  expect(screen.getByText('Custom content v2')).toBeTruthy()
  expect(read).toHaveBeenCalledTimes(2)
  expect(h.instance.getSnapshot().byTab[TAB_ID]?.version).toBe('v2')
  expect(screen.queryByText('changed')).toBeNull()
  expect(h.read).not.toHaveBeenCalled()
  expect(h.bytes).not.toHaveBeenCalled()
  expect(h.instance.getSnapshot().byTab[TAB_ID]?.complete).toBeUndefined()
})

const definition: DocumentPreviewDefinition = {
  id: 'extension-renderer', extensions: ['md'], binaryExtensions: ['md'], title: () => 'Extension', loading: 'renderer',
}
type RendererRequest = Extract<DocumentContent, { kind: 'renderer' }>

function setup() {
  const h = rig()
  const owners: DocumentBodyOwner[] = []
  const renderSlot = vi.fn((name: string, input: unknown) => {
    if (name === 'sidebar.right.tab.document') owners.push(input as DocumentBodyOwner)
    return null
  })
  const props = (definitions: readonly DocumentPreviewDefinition[] = [definition]): TextPreviewProps => ({
    ...h.props(), useDocumentPreviews: selector => selector(definitions), renderSlot,
  })
  const request = (): RendererRequest => {
    const content = owners.at(-1)?.content
    if (content?.kind !== 'renderer') throw new Error('missing renderer-owned request')
    return content
  }
  return { h, owners, renderSlot, props, request }
}

it('mounts a renderer-owned request without reading bytes and forwards the same content to its action seat', () => {
  const h = setup()
  render(<TextPreview {...h.props()} />)
  const request = h.request()
  expect(request.revision).toBe(1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({
    mode: 'renderer', contentRendererId: definition.id, loading: true, version: undefined, pages: {}, loadRevision: 1,
  })
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.complete).toBeUndefined()
  const action = h.renderSlot.mock.calls.find(([name]) => name === 'sidebar.right.tab.document.action')
  expect(action?.[1]).toEqual({ content: request })
  expect(h.h.read).not.toHaveBeenCalled()
  expect(h.h.bytes).not.toHaveBeenCalled()
})

it('retains renderer revision and view state across remounts and waits for reload when automatic refresh is paused', () => {
  const h = setup()
  let mounted = render(<TextPreview {...h.props()} />)
  const revision = h.request().revision
  act(() => {
    h.request().loaded('v1')
    h.h.instance.actions.scrolled(TAB_ID, 77)
    h.h.instance.actions.toggledAutoRefresh(TAB_ID)
  })
  mounted.unmount()
  mounted = render(<TextPreview {...h.props()} />)
  expect(h.request().revision).toBe(revision)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ version: 'v1', loading: false, scrollTop: 77, autoRefresh: false })
  expect(mounted.container.querySelector('[data-textpreview-body]')?.scrollTop).toBe(77)
  h.h.setVersion('v2')
  mounted.rerender(<TextPreview {...h.props()} />)
  expect(screen.getByText('changed')).toBeTruthy()
  expect(h.request().revision).toBe(revision)
  fireEvent.click(screen.getByRole('button', { name: 'reloadNow' }))
  expect(h.request().revision).toBe(revision + 1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ version: undefined, observedVersion: 'v2', loading: true, scrollTop: 77 })
  act(() => { h.request().loaded('v2') })
  expect(screen.queryByText('changed')).toBeNull()
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ version: 'v2', loading: false, scrollTop: 77 })
})

it('rejects a superseded renderer revision\'s late version and failure reports', () => {
  const h = setup()
  render(<TextPreview {...h.props()} />)
  const previous = h.request()
  fireEvent.click(screen.getByRole('button', { name: 'reload' }))
  const current = h.request()
  expect(current.revision).toBe(previous.revision + 1)
  const pending = h.h.instance.getSnapshot()
  act(() => { previous.failed(); previous.loaded('retired') })
  expect(h.h.instance.getSnapshot()).toBe(pending)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.loading).toBe(true)
  act(() => { current.loaded('v2') })
  const settled = h.h.instance.getSnapshot()
  act(() => { previous.loaded('v1'); previous.failed() })
  expect(h.h.instance.getSnapshot()).toBe(settled)
  expect(settled.byTab[TAB_ID]).toMatchObject({ version: 'v2', loading: false })
})

it('isolates a replacement implementation with the same renderer-owned loading mode', () => {
  const h = setup()
  const mounted = render(<TextPreview {...h.props()} />)
  const previous = h.request()
  mounted.rerender(<TextPreview {...h.props([{ ...definition, id: 'alternative-renderer' }])} />)
  const current = h.request()
  expect(current.revision).toBe(previous.revision + 1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.contentRendererId).toBe('alternative-renderer')
  act(() => { current.loaded('v2') })
  const settled = h.h.instance.getSnapshot()
  act(() => { previous.loaded('v1'); previous.failed() })
  expect(h.h.instance.getSnapshot()).toBe(settled)
  expect(settled.byTab[TAB_ID]).toMatchObject({ contentRendererId: 'alternative-renderer', version: 'v2', loading: false })
})

it('retires renderer-owned callbacks when complete-byte loading takes over', async () => {
  const h = setup()
  const bytes = byteResult(new Uint8Array([3, 4, 5]))
  h.h.bytes.mockResolvedValue(bytes)
  const mounted = render(<TextPreview {...h.props()} />)
  const previous = h.request()
  mounted.rerender(<TextPreview {...h.props([{ ...definition, id: 'complete-reader', loading: 'bytes-complete' }])} />)
  await settle()
  const settled = h.h.instance.getSnapshot()
  act(() => { previous.loaded('retired'); previous.failed() })
  expect(h.h.instance.getSnapshot()).toBe(settled)
  expect(settled.byTab[TAB_ID]).toMatchObject({ mode: 'bytes-complete', loading: false, version: 'v1', pages: {} })
  expect(settled.byTab[TAB_ID]?.contentRendererId).toBeUndefined()
  expect(settled.byTab[TAB_ID]?.complete?.data).toEqual(new Uint8Array([3, 4, 5]))
  expect(h.h.bytes).toHaveBeenCalledOnce()
  expect(h.h.read).not.toHaveBeenCalled()
})

it('forgets an ended tab and ignores late renderer reports without recreating state', () => {
  const h = setup()
  render(<TextPreview {...h.props()} />)
  const previous = h.request()
  act(() => { h.h.controller.abort() })
  const closed = h.h.instance.getSnapshot()
  expect(closed.byTab[TAB_ID]).toBeUndefined()
  act(() => { previous.loaded('v1'); previous.failed(); previous.reload() })
  expect(h.h.instance.getSnapshot()).toBe(closed)
  expect(h.h.read).not.toHaveBeenCalled()
  expect(h.h.bytes).not.toHaveBeenCalled()
})

it('starts no renderer preparation or store write for an already closed request', () => {
  const h = rig()
  h.controller.abort()
  const closed = h.instance.getSnapshot()
  h.face.prepareRenderer(TAB_ID, h.controller.signal, definition.id, 'v1')
  h.face.prepareRenderer(TAB_ID, h.controller.signal, definition.id, 'v2', true)
  expect(h.instance.getSnapshot()).toBe(closed)
  expect(closed.byTab[TAB_ID]).toBeUndefined()
  expect(h.read).not.toHaveBeenCalled()
  expect(h.bytes).not.toHaveBeenCalled()
})

it('ends a failed renderer load and retries only after a later resource change', () => {
  const h = setup()
  render(<TextPreview {...h.props()} />)
  const failed = h.request()
  act(() => { failed.failed() })
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: false, version: undefined, loadRevision: failed.revision })
  act(() => { failed.failed() })
  expect(h.request().revision).toBe(failed.revision)
  act(() => {
    h.h.setVersion('v2')
    h.h.instance.actions.resourceChanged(TAB_ID)
  })
  expect(h.request().revision).toBe(failed.revision + 1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: true, observedVersion: 'v2', resourcesDirty: false })
  act(() => { h.request().loaded('v2') })
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: false, version: 'v2' })
})

it('keeps a pending renderer revision while automatic refresh is paused and exposes a later displayed-version change', () => {
  const h = setup()
  const mounted = render(<TextPreview {...h.props()} />)
  const pending = h.request()
  act(() => { h.h.instance.actions.toggledAutoRefresh(TAB_ID) })
  h.h.setVersion('v2')
  mounted.rerender(<TextPreview {...h.props()} />)
  expect(h.request().revision).toBe(pending.revision)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.loading).toBe(true)
  act(() => { pending.loaded('v1') })
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: false, version: 'v1', loadRevision: pending.revision })
  expect(screen.getByText('changed')).toBeTruthy()
})

it('retains changes received during loading and refreshes after the renderer settles', () => {
  const h = setup()
  render(<TextPreview {...h.props()} />)
  const pending = h.request()
  act(() => {
    h.h.setVersion('v2')
    h.h.instance.actions.resourceChanged(TAB_ID)
  })
  expect(h.request().revision).toBe(pending.revision)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.resourcesDirty).toBe(true)
  act(() => { pending.loaded('v1') })
  expect(h.request().revision).toBe(pending.revision + 1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: true, version: undefined, observedVersion: 'v2', resourcesDirty: false })
  act(() => { h.request().loaded('v2') })
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: false, version: 'v2', resourcesDirty: false })
  expect(screen.queryByText('changed')).toBeNull()
})

it('does not start renderer reloads while its resource provider is absent', () => {
  const h = setup()
  const mounted = render(<TextPreview {...h.props()} />)
  const initial = h.request()
  act(() => { initial.loaded('v1') })
  const resource = h.h.useResource()
  h.h.useResource.mockReturnValue({ status: 'none', value: undefined, failure: undefined })
  mounted.rerender(<TextPreview {...h.props()} />)
  fireEvent.click(screen.getByRole('button', { name: 'reload' }))
  expect(h.request().revision).toBe(initial.revision)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]).toMatchObject({ loading: false, version: 'v1' })
  h.h.useResource.mockReturnValue(resource)
  mounted.rerender(<TextPreview {...h.props()} />)
  fireEvent.click(screen.getByRole('button', { name: 'reload' }))
  expect(h.request().revision).toBe(initial.revision + 1)
  expect(h.h.instance.getSnapshot().byTab[TAB_ID]?.loading).toBe(true)
  expect(h.h.read).not.toHaveBeenCalled()
  expect(h.h.bytes).not.toHaveBeenCalled()
})
