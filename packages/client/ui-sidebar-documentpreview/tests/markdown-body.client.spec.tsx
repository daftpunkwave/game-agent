// @vitest-environment jsdom
/** Markdown preview uses one accumulated document across page arrivals and EOF. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { StrictMode } from 'react'
import { MarkdownDelegateProvider, type MarkdownDelegate } from '@game-agent/client-ui-primitives'
import { makeTranslate, RemoteError } from '@game-agent/client-test-runtime'
import type { RemoteResult } from '@game-agent/api-remotes/client'
import { MarkdownBody, type MarkdownBodyProps, type ReadMarkdownImage } from '../src/client/markdown/MarkdownBody.tsx'
import { MARKDOWN_IMAGE_BYTE_LIMIT } from '../src/client/markdown/path-images.ts'
import type { DocumentFileBytes } from '../src/client/rpc.ts'
import { en, zh } from '../src/client/markdown/locales.ts'
import type { DocumentContent } from '../src/client/document/contract.ts'

let controller: AbortController
let createDescriptor: PropertyDescriptor | undefined
let revokeDescriptor: PropertyDescriptor | undefined
const create = vi.fn<(blob: Blob) => string>()
const revoke = vi.fn<(url: string) => void>()
const noResources = (): void => {}
const unavailable: ReadMarkdownImage = async (_file, path) => ({
  ok: false, error: new RemoteError('workspace-file/not-found', 'Image unavailable', { path }),
})

beforeEach(() => {
  controller = new AbortController()
  createDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
  revokeDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
  create.mockReset().mockImplementation(() => `blob:https://preview.invalid/${create.mock.calls.length}`)
  revoke.mockReset()
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: create })
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke })
})

afterEach(() => {
  try { cleanup() } finally {
    if (createDescriptor === undefined) Reflect.deleteProperty(URL, 'createObjectURL')
    else Object.defineProperty(URL, 'createObjectURL', createDescriptor)
    if (revokeDescriptor === undefined) Reflect.deleteProperty(URL, 'revokeObjectURL')
    else Object.defineProperty(URL, 'revokeObjectURL', revokeDescriptor)
    vi.restoreAllMocks()
  }
})

function imageBytes(path = '/work/guide/images/a.png', data: Uint8Array<ArrayBuffer> = new Uint8Array([1, 2, 3]),
  eof = true): RemoteResult<DocumentFileBytes> {
  return { ok: true, value: { absolutePath: path, version: 'image-v1', offset: 0, data, bytes: data.byteLength, eof } }
}

function content(pageTexts: readonly string[], eof: boolean): DocumentContent {
  let offset = 1
  const pages = pageTexts.map((text) => {
    const lines = text.split('\n').length
    const page = { offset, text, lines }
    offset += lines
    return page
  })
  return { kind: 'text', text: pageTexts.join('\n'), pages, eof }
}

function props(value: DocumentContent, t: MarkdownBodyProps['t'] = makeTranslate(en), absolutePath?: string,
  overrides: Partial<MarkdownBodyProps> = {}): MarkdownBodyProps {
  return {
    resourceAddress: 'game-agent-resource://file/session/markdown/notes.md', content: value, wrap: false, t,
    readImage: unavailable, addResource: noResources, setResources: noResources,
    useTabInfo: () => ({ tab: { signal: controller.signal } }),
    useResource: () => ({
      status: absolutePath === undefined ? 'loading' : 'live',
      value: absolutePath === undefined ? undefined : { absolutePath, version: 'v1' },
      failure: undefined,
    }),
    ...overrides,
  } as MarkdownBodyProps
}

describe('MarkdownBody', () => {
  it.each(['http://localhost/', 'game-agent-app://app/'])('uses bounded image bytes and inert failure text under %s', async (base) => {
    vi.spyOn(document, 'baseURI', 'get').mockReturnValue(base)
    const readImage = vi.fn<ReadMarkdownImage>(async (_file, path) => imageBytes(
      path.startsWith('/') ? path : `/work/guide/${path}`,
    ))
    const addResource = vi.fn()
    const text = '![relative](images/a.png) ![absolute](/work/assets/a.png) ![external](https://example.test/a.png)'
    const view = render(<MarkdownBody {...props(content([text], true), undefined, '/work/guide/notes.md', { readImage, addResource })} />)
    expect(view.getByText('relative').tagName).toBe('SPAN')
    expect(view.getByAltText('external').getAttribute('src')).toBe('https://example.test/a.png')
    await waitFor(() => { expect(view.getByAltText('relative').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    expect(view.getByAltText('absolute').getAttribute('src')).toBe('blob:https://preview.invalid/2')
    expect(readImage).toHaveBeenCalledTimes(2)
    expect(readImage.mock.calls.map(([file, path]) => [file, path])).toEqual([
      [{ sessionId: 'markdown', path: 'notes.md' }, 'images/a.png'],
      [{ sessionId: 'markdown', path: 'notes.md' }, '/work/assets/a.png'],
    ])
    expect(addResource.mock.calls.map(([address]) => address)).toEqual([
      'game-agent-resource://file/session/markdown//work/guide/images/a.png?workspaceOnly=1',
      'game-agent-resource://file/session/markdown//work/assets/a.png?workspaceOnly=1',
    ])
    fireEvent.error(view.getByAltText('relative'))
    expect(view.getByText('relative').tagName).toBe('SPAN')
    expect(readImage).toHaveBeenCalledTimes(2)
  })

  it('resolves reference images only at EOF with safe metadata and delegates relative resolution to the Host', async () => {
    const first = '![figure][image]'
    const second = '\n[image]: images/a.png'
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue(imageBytes())
    const options = { readImage }
    const view = render(<MarkdownBody {...props(content([first], false), undefined, undefined, options)} />)
    view.rerender(<MarkdownBody {...props(content([first, second], false), undefined, '/work/guide/notes.md', options)} />)
    expect(view.container.querySelector('img')).toBeNull()
    expect(readImage).not.toHaveBeenCalled()
    view.rerender(<MarkdownBody {...props(content([first, second], true), undefined, undefined, options)} />)
    expect(view.container.querySelector('img')).toBeNull()
    expect(readImage).not.toHaveBeenCalled()
    for (const [index, directory] of ['/work/guide', '/other'].entries()) {
      view.rerender(<MarkdownBody {...props(content([first, second], true), undefined, `${directory}/notes.md`, options)} />)
      await waitFor(() => { expect(view.getByAltText('figure').getAttribute('src')).toBe(`blob:https://preview.invalid/${index + 1}`) })
      expect(readImage.mock.calls[index]?.slice(0, 2)).toEqual([{ sessionId: 'markdown', path: 'notes.md' }, 'images/a.png'])
    }
    expect(revoke).toHaveBeenCalledWith('blob:https://preview.invalid/1')
  })

  it('starts no reads or Blob creation during a render-only pass', () => {
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue(imageBytes())
    const html = renderToString(<MarkdownBody {...props(content(['![figure](images/a.png)'], true), undefined,
      '/work/guide/notes.md', { readImage })} />)
    expect(html).toContain('figure')
    expect(html).not.toContain('<img')
    expect(readImage).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('uses safe document metadata and reloads image URLs on source version or text changes', async () => {
    const readImage = vi.fn<ReadMarkdownImage>(async (_file, path) => imageBytes(`/work/guide/${path}`))
    const addResource = vi.fn()
    const setResources = vi.fn()
    const metadata = { status: 'live' as const, value: { absolutePath: '/work/guide/notes.md', version: 'v1' }, failure: undefined }
    const observe = vi.fn(() => metadata)
    const owner = props(content(['![figure](images/a.png)'], true), undefined, undefined, {
      readImage, addResource, setResources, useResource: observe as unknown as MarkdownBodyProps['useResource'],
    })
    const view = render(<MarkdownBody {...owner} />)
    await waitFor(() => { expect(view.getByAltText('figure').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    expect(observe).toHaveBeenCalledWith('game-agent-resource://file/session/markdown/notes.md?workspaceOnly=1')
    view.rerender(<MarkdownBody {...owner} wrap />)
    expect(readImage).toHaveBeenCalledTimes(1)
    metadata.value.version = 'v2'
    view.rerender(<MarkdownBody {...owner} />)
    expect(revoke).toHaveBeenCalledWith('blob:https://preview.invalid/1')
    expect(readImage.mock.calls[0]?.[2].aborted).toBe(true)
    await waitFor(() => { expect(view.getByAltText('figure').getAttribute('src')).toBe('blob:https://preview.invalid/2') })
    view.rerender(<MarkdownBody {...owner} content={content(['![next](images/b.png)'], true)} />)
    expect(revoke).toHaveBeenCalledWith('blob:https://preview.invalid/2')
    await waitFor(() => { expect(view.getByAltText('next').getAttribute('src')).toBe('blob:https://preview.invalid/3') })
    expect(readImage).toHaveBeenCalledTimes(3)
    expect(addResource.mock.calls.every(([address]) => address.endsWith('?workspaceOnly=1'))).toBe(true)
    view.unmount()
    expect(revoke.mock.calls.map(([url]) => url)).toEqual([
      'blob:https://preview.invalid/1', 'blob:https://preview.invalid/2', 'blob:https://preview.invalid/3',
    ])
    expect(readImage.mock.calls.every(([, , signal]) => signal.aborted)).toBe(true)
    expect(setResources).toHaveBeenLastCalledWith([])
  })

  it('keeps an outside-workspace reference inert and never subscribes to its metadata', async () => {
    const readImage = vi.fn<ReadMarkdownImage>(async (_file, path) => ({
      ok: false, error: new RemoteError('workspace-file/outside-workspace', 'Outside workspace', { path }),
    }))
    const addResource = vi.fn()
    const text = '![secret][outside]\n\n[outside]: ../../secret.png\n\n![absolute](/outside/secret.png)'
    const view = render(<MarkdownBody {...props(content([text], true), undefined, '/work/guide/notes.md', { readImage, addResource })} />)
    await act(async () => {})
    expect(readImage.mock.calls.map(([, path]) => path)).toEqual(['../../secret.png', '/outside/secret.png'])
    expect(view.container.querySelector('img')).toBeNull()
    expect(view.getByText('secret').tagName).toBe('SPAN')
    expect(view.getByText('absolute').tagName).toBe('SPAN')
    expect(create).not.toHaveBeenCalled()
    expect(addResource).not.toHaveBeenCalled()
  })

  it.each(['partial', 'oversized', 'nonzero offset', 'mismatched size', 'empty'])('does not display %s image bytes', async (kind) => {
    const data = new Uint8Array(kind === 'oversized' ? MARKDOWN_IMAGE_BYTE_LIMIT + 1 : kind === 'empty' ? 0 : 3)
    const result = imageBytes('/work/guide/a.png', data, kind !== 'partial')
    if (!result.ok) throw new Error('Expected image bytes')
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue({ ok: true, value: {
      ...result.value, offset: kind === 'nonzero offset' ? 1 : 0,
      bytes: kind === 'mismatched size' ? data.byteLength + 1 : data.byteLength,
    } })
    const addResource = vi.fn()
    const view = render(<MarkdownBody {...props(content(['![figure](a.png)'], true), undefined, '/work/guide/notes.md', { readImage, addResource })} />)
    await act(async () => {})
    expect(view.getByText('figure').tagName).toBe('SPAN')
    expect(view.container.querySelector('img')).toBeNull()
    expect(create).not.toHaveBeenCalled()
    expect(addResource).not.toHaveBeenCalled()
  })

  it('revokes loaded URLs and ignores pending responses when the tab signal aborts', async () => {
    const late = Promise.withResolvers<RemoteResult<DocumentFileBytes>>()
    const readImage = vi.fn<ReadMarkdownImage>((_file, path) => path === 'late.png' ? late.promise : Promise.resolve(imageBytes()))
    const addResource = vi.fn()
    const view = render(<MarkdownBody {...props(content(['![ready](ready.png) ![late](late.png)'], true), undefined,
      '/work/guide/notes.md', { readImage, addResource })} />)
    await waitFor(() => { expect(view.getByAltText('ready').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    await act(async () => { controller.abort() })
    expect(readImage.mock.calls.every(([, , signal]) => signal.aborted)).toBe(true)
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:https://preview.invalid/1')
    expect(view.container.querySelector('img')).toBeNull()
    await act(async () => { late.resolve(imageBytes('/work/guide/late.png')) })
    expect(create).toHaveBeenCalledTimes(1)
    expect(addResource).toHaveBeenCalledTimes(1)
    expect(view.getByText('late').tagName).toBe('SPAN')
  })

  it('aborts a replaced tab generation and never writes its late bytes into the new tab', async () => {
    const late = Promise.withResolvers<RemoteResult<DocumentFileBytes>>()
    const oldAdd = vi.fn()
    const newAdd = vi.fn()
    const readImage = vi.fn<ReadMarkdownImage>((file) => file.sessionId === 'markdown'
      ? late.promise : Promise.resolve(imageBytes('/new/a.png')))
    const owner = props(content(['![figure](a.png)'], true), undefined, '/work/guide/notes.md', { readImage, addResource: oldAdd })
    const view = render(<MarkdownBody {...owner} />)
    const oldSignal = readImage.mock.calls[0]![2]
    controller = new AbortController()
    view.rerender(<MarkdownBody {...owner} resourceAddress="game-agent-resource://file/session/new-session/other.md" addResource={newAdd} />)
    await waitFor(() => { expect(view.getByAltText('figure').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    expect(oldSignal.aborted).toBe(true)
    await act(async () => { late.resolve(imageBytes('/old/a.png')) })
    expect(create).toHaveBeenCalledTimes(1)
    expect(oldAdd).not.toHaveBeenCalled()
    expect(newAdd).toHaveBeenCalledExactlyOnceWith('game-agent-resource://file/session/new-session//new/a.png?workspaceOnly=1')
    expect(view.getByAltText('figure').getAttribute('src')).toBe('blob:https://preview.invalid/1')
    view.unmount()
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:https://preview.invalid/1')
  })

  it('bounds reads to 16 unique images, two active calls, and a 32 MiB Blob budget', async () => {
    const data = new Uint8Array(MARKDOWN_IMAGE_BYTE_LIMIT)
    let active = 0
    let peak = 0
    const pending: Array<() => void> = []
    const readImage = vi.fn<ReadMarkdownImage>((_file, path) => {
      active++
      peak = Math.max(peak, active)
      return new Promise(resolve => pending.push(() => {
        active--
        resolve(imageBytes(`/work/guide/${path}`, data))
      }))
    })
    const text = Array.from({ length: 20 }, (_, index) => `![image-${index}](images/${index}.png)`).join(' ')
      + ' ![duplicate](images/0.png?size=2#detail)'
    const view = render(<MarkdownBody {...props(content([text], true), undefined, '/work/guide/notes.md', { readImage })} />)
    expect(readImage).toHaveBeenCalledTimes(2)
    for (let batch = 0; batch < 8; batch++) {
      await act(async () => { for (const settle of pending.splice(0)) settle() })
    }
    expect(readImage).toHaveBeenCalledTimes(16)
    expect(peak).toBe(2)
    expect(create).toHaveBeenCalledTimes(16)
    expect(create.mock.calls.reduce((total, [blob]) => total + blob.size, 0)).toBe(32 * 1024 * 1024)
    expect(view.getByAltText('duplicate').getAttribute('src')).toBe(view.getByAltText('image-0').getAttribute('src'))
    for (let index = 16; index < 20; index++) expect(view.getByText(`image-${index}`).tagName).toBe('SPAN')
    view.unmount()
    expect(revoke).toHaveBeenCalledTimes(16)
  })

  it('cancels queued reads on unmount and ignores every late response', async () => {
    const late = Promise.withResolvers<RemoteResult<DocumentFileBytes>>()
    const readImage = vi.fn<ReadMarkdownImage>().mockReturnValue(late.promise)
    const addResource = vi.fn()
    const view = render(<MarkdownBody {...props(content(['![a](a.png) ![b](b.png) ![c](c.png)'], true), undefined,
      '/work/guide/notes.md', { readImage, addResource })} />)
    expect(readImage).toHaveBeenCalledTimes(2)
    view.unmount()
    expect(readImage.mock.calls.every(([, , signal]) => signal.aborted)).toBe(true)
    await act(async () => { late.resolve(imageBytes()) })
    expect(readImage).toHaveBeenCalledTimes(2)
    expect(create).not.toHaveBeenCalled()
    expect(addResource).not.toHaveBeenCalled()
  })

  it('survives StrictMode effect replay without using an aborted response or leaking a URL', async () => {
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue(imageBytes())
    const view = render(<StrictMode><MarkdownBody {...props(content(['![figure](a.png)'], true), undefined,
      '/work/guide/notes.md', { readImage })} /></StrictMode>)
    await waitFor(() => { expect(view.getByAltText('figure').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    expect(readImage).toHaveBeenCalledTimes(2)
    expect(readImage.mock.calls[0]?.[2].aborted).toBe(true)
    expect(create).toHaveBeenCalledTimes(1)
    view.unmount()
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:https://preview.invalid/1')
  })

  it('omits raw script and image HTML and never treats unsupported URI forms as Host paths', async () => {
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue(imageBytes())
    const text = [
      '# Safe', '', '<script>rawScript()</script>', '', '<img src="file:///outside/secret.png" onerror="rawImage()">', '',
      '<iframe src="file:///outside/secret.html"></iframe>', '',
      '![file](file:///outside/a.png) ![relative-url](//cdn.test/a.png) ![percent](a%ZZ.png) ![html](a.html)', '',
      '```html', '<script>inertFence()</script>', '```',
    ].join('\n')
    const view = render(<MarkdownBody {...props(content([text], true), undefined, '/work/guide/notes.md', { readImage })} />)
    await act(async () => {})
    expect(view.container.querySelector('script, img, iframe, object, embed')).toBeNull()
    expect(view.container.textContent).not.toContain('rawScript')
    expect(view.container.textContent).not.toContain('rawImage')
    expect(view.container.querySelector('pre')?.textContent).toBe('<script>inertFence()</script>')
    expect(readImage).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('uses SVG only as an img Blob and prevents an ancestor image route from bypassing the resolver', async () => {
    const data = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>svgScript()</script></svg>')
    const readImage = vi.fn<ReadMarkdownImage>().mockResolvedValue(imageBytes('/work/guide/a.svg', data))
    const unsafeResolve = vi.fn(() => 'https://preview.invalid/api/file?path=/outside/a.svg')
    const fileImages: NonNullable<MarkdownDelegate['fileImages']> = {
      resolve: unsafeResolve,
      fileDrag: { prepare: async () => ({ start: () => true, release: () => {} }), reportFailure: () => {} },
      labels: { dialog: 'Image preview', close: 'Close', open: 'Open image', loading: 'Loading image', failed: 'Image unavailable' },
    }
    const view = render(<MarkdownDelegateProvider fileImages={fileImages}>
      <MarkdownBody {...props(content(['![vector](a.svg)'], true), undefined, '/work/guide/notes.md', { readImage })} />
    </MarkdownDelegateProvider>)
    await waitFor(() => { expect(view.getByAltText('vector').getAttribute('src')).toBe('blob:https://preview.invalid/1') })
    expect(create.mock.calls[0]?.[0].type).toBe('image/svg+xml')
    expect(create.mock.calls[0]?.[0].size).toBe(data.byteLength)
    expect(view.container.querySelector('svg, script, iframe, object, embed')).toBeNull()
    expect(view.container.textContent).not.toContain('svgScript')
    expect(unsafeResolve).not.toHaveBeenCalled()
  })

  it('renders GFM headings, tables, task lists, strikeout, and localized code and footnote chrome', () => {
    const text = [
      '# Notes', '', '| Item | Value |', '| --- | --- |', '| a | 1 |', '',
      '- [x] Done', '- [ ] Pending', '', '~~Old~~ and **new**.', '',
      '```ts', 'const answer = 42', '```', '', 'Note[^one].', '', '[^one]: Detail.',
    ].join('\n')
    const view = render(<MarkdownBody {...props(content([text], true))} />)
    expect(view.getByRole('heading', { name: 'Notes' })).toBeDefined()
    expect(view.getAllByRole('columnheader').map(node => node.textContent)).toEqual(['Item', 'Value'])
    expect(view.getAllByRole('cell').map(node => node.textContent)).toEqual(['a', '1'])
    const tasks = view.getAllByRole('checkbox') as HTMLInputElement[]
    expect(tasks.map(task => task.checked)).toEqual([true, false])
    expect(tasks.every(task => task.disabled)).toBe(true)
    expect(view.container.querySelector('del')?.textContent).toBe('Old')
    expect(view.container.querySelector('strong')?.textContent).toBe('new')
    expect(view.getByRole('button', { name: 'Copy' })).toBeDefined()
    expect(view.getByRole('heading', { name: 'Footnotes' })).toBeDefined()
    expect(view.container.querySelector('pre')?.textContent).toBe('const answer = 42')
  })

  it('retains the Markdown and highlighted fence elements as pages extend and close a fence', () => {
    const first = '# Notes\n\nIntroduction.\n\n```ts\nconst first = 1'
    const second = 'const second = 2\n```\n\nFollowing paragraph.'
    const view = render(<MarkdownBody {...props(content([first], false))} />)
    const document = view.container.querySelector('[data-document-markdown]')
    const heading = view.getByRole('heading', { name: 'Notes' })
    const code = view.container.querySelector('pre.shiki')
    const firstLine = code?.querySelector('.line')
    expect(firstLine?.textContent).toBe('const first = 1')

    view.rerender(<MarkdownBody {...props(content([first, second], false))} />)
    expect(view.container.querySelector('[data-document-markdown]')).toBe(document)
    expect(view.getByRole('heading', { name: 'Notes' })).toBe(heading)
    expect(view.container.querySelectorAll('pre')).toHaveLength(1)
    expect(view.container.querySelector('pre.shiki')).toBe(code)
    expect(code?.querySelector('.line')).toBe(firstLine)
    expect(code?.textContent).toBe('const first = 1\nconst second = 2')
    expect(view.getByText('Following paragraph.')).toBeDefined()

    view.rerender(<MarkdownBody {...props(content([first, second], true))} />)
    expect(view.container.querySelector('pre.shiki')).toBe(code)
    expect(code?.querySelector('.line')).toBe(firstLine)
  })

  it('resolves cross-page references and math when the cumulative text reaches EOF', () => {
    const first = 'Read [the guide][guide].\n\nFirst.\n\nSecond.\n\nThird.\n\nFourth.'
    const second = '\n[guide]: https://example.test/guide\n\nValue $x^2$.'
    const view = render(<MarkdownBody {...props(content([first], false))} />)
    view.rerender(<MarkdownBody {...props(content([first, second], false))} />)
    expect(view.container.querySelector('.katex')).toBeNull()
    view.rerender(<MarkdownBody {...props(content([first, second], true))} />)
    expect(view.container.querySelector('a[href="https://example.test/guide"]')?.textContent).toBe('the guide')
    expect(view.container.querySelector('.katex')).not.toBeNull()
  })

  it('updates labels when translations change without replacing the translation function', () => {
    let dictionary = en
    const t: MarkdownBodyProps['t'] = key => Object.hasOwn(dictionary, key) ? dictionary[key as keyof typeof dictionary] : key
    const text = '```ts\nconst answer = 42\n```\n\nNote[^one].\n\n[^one]: Detail.'
    const value = content([text], true)
    const view = render(<MarkdownBody {...props(value, t)} />)
    expect(view.getByRole('button', { name: 'Copy' })).toBeDefined()
    dictionary = zh
    view.rerender(<MarkdownBody {...props(value, t)} />)
    expect(view.getByRole('button', { name: '复制' })).toBeDefined()
    expect(view.getByRole('heading', { name: '脚注' })).toBeDefined()
  })

  it('renders leading YAML frontmatter as fields instead of a heading', async () => {
    const text = [
      '---', 'name: pdf', 'description: >-', '  Extract text', '  from PDF files.',
      'metadata:', '  tags: [docs, pdf]', 'anchor: &list [a]', 'copy: *list', 'license:', 'version: 1.0', 'beta: true', '1: one', '? orphan',
      '---', '', '# Body',
    ].join('\n')
    const view = render(<MarkdownBody {...props(content([text], true))} />)
    // The lazily loaded field-list chunk can exceed the default 1 s wait under coverage.
    const fields = await vi.waitUntil(() => view.container.querySelector('[data-document-frontmatter] dl'), { timeout: 10_000 })
    expect([...fields.querySelectorAll('dt')].map(node => node.textContent))
      .toEqual(['name', 'description', 'metadata', 'anchor', 'copy', 'license', 'version', 'beta', '1', 'orphan'])
    expect([...fields.querySelectorAll('dd')].map(node => node.textContent)).toEqual([
      'pdf', 'Extract text from PDF files.', 'tags: [docs, pdf]', '[a]', '*list', '', '1.0', 'true', 'one', '',
    ])
    expect(view.getAllByRole('heading').map(node => node.textContent)).toEqual(['Body'])
  })

  it('removes collection indentation without interpreting authored pattern characters', async () => {
    const text = [
      '---', 'metadata:', '  patterns:', '    - "(a+)+$"', '    - "[.*]{1,500000}"',
      '  flags: [g, u]', 'inline: {nested: ["^\\\\d+$", false]}', '---', '', '# Body',
    ].join('\n')
    const view = render(<MarkdownBody {...props(content([text], true))} />)
    const fields = await vi.waitUntil(() => view.container.querySelector('[data-document-frontmatter] dl'), { timeout: 10_000 })
    expect([...fields.querySelectorAll('dd')].map(node => node.textContent)).toEqual([
      'patterns:\n  - "(a+)+$"\n  - "[.*]{1,500000}"\nflags: [g, u]',
      '{nested: ["^\\\\d+$", false]}',
    ])
    expect(view.getByRole('heading', { name: 'Body' })).toBeDefined()
  })

  it.each([
    ['invalid YAML', 'name: [unclosed'],
    ['a scalar document', '~'],
    ['a sequence document', '- first\n- second'],
  ])('shows the verbatim frontmatter source for %s', async (_, source) => {
    const view = render(<MarkdownBody {...props(content([`---\r\n${source}\r\n...\r\nBody.`], true))} />)
    await act(async () => { await import('../src/client/markdown/frontmatter-fields.tsx') })
    const block = view.container.querySelector('[data-document-frontmatter]')
    expect(block?.querySelector('dl')).toBeNull()
    expect(block?.querySelector('pre')?.textContent).toBe(source)
    expect(view.getByText('Body.')).toBeDefined()
  })

  it('collapses frontmatter without content and keeps an unterminated opening rule as Markdown', async () => {
    const view = render(<MarkdownBody {...props(content(['---\nname: pdf\n---\nBody.'], true))} />)
    const block = await vi.waitUntil(() => view.container.querySelector('[data-document-frontmatter]:has(dl)'))
    view.rerender(<MarkdownBody {...props(content(['---\n# comment\n---\nBody.'], true))} />)
    expect(view.container.querySelector('[data-document-frontmatter]')).toBe(block)
    expect(block.childElementCount).toBe(0)
    view.rerender(<MarkdownBody {...props(content(['---\n---\n# Next\n\n---\nTail'], true))} />)
    expect(view.container.querySelector('[data-document-frontmatter]')?.childElementCount).toBe(0)
    expect(view.getByRole('heading', { name: 'Next' })).toBeDefined()
    expect(view.getByText('Tail')).toBeDefined()
    view.rerender(<MarkdownBody {...props(content(['---\nname: pdf'], false))} />)
    expect(view.container.querySelector('[data-document-frontmatter]')).toBeNull()
    expect(view.container.querySelector('hr')).not.toBeNull()
  })

  it.each([
    ['a leading blank line', '\n---\nname: pdf\n---\nBody.'],
    ['leading text', 'Intro.\n\n---\nname: pdf\n---\nBody.'],
    ['an indented opening rule', ' ---\nname: pdf\n---\nBody.'],
  ])('treats a delimiter pair after %s as Markdown', (_, text) => {
    const view = render(<MarkdownBody {...props(content([text], true))} />)
    expect(view.container.querySelector('[data-document-frontmatter]')).toBeNull()
    expect(view.getByText('Body.')).toBeDefined()
  })

  it('renders empty text and leaves non-text deliveries to their selected implementation', () => {
    const view = render(<MarkdownBody {...props({ kind: 'text', text: '', pages: [], eof: true })} />)
    expect(view.container.querySelector('[data-document-markdown]')?.textContent).toBe('')
    view.rerender(<MarkdownBody {...props({ kind: 'bytes', data: new TextEncoder().encode('text') })} />)
    expect(view.container.childElementCount).toBe(0)
  })
})
