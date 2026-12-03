// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { FILE_DRAG_TOKEN_TYPE } from '@game-agent/util-file-drag'
import type {
  ComposerAttachment, ComposerAttachmentsOwnerProps, ComposerAttachmentsProps,
} from '@game-agent/client-ui-conversation/client'
import { ComposerAttachments } from '../src/client/ComposerAttachments.tsx'

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const t = ((key: string, params?: Readonly<Record<string, unknown>>): string => {
  const messages: Record<string, string> = {
    'attachment.pending': '待发送附件',
    'attachment.scrollLeft': '向左滚动附件',
    'attachment.scrollRight': '向右滚动附件',
    'file.pending': '待发送文件',
    'file.uploading': '上传中…',
    'file.uploadFailed': '上传失败，点击重试',
    'file.label': '文件',
    'image.pending': '待发送图片',
    'image.original': '原图',
    'image.preview': '原图预览',
    'image.closePreview': '关闭原图预览',
    'image.openOriginal': '查看原图',
    'attachment.dropBlocked': '当前无法添加文件或图片',
    'attachment.dropTitle': '文件或图片拖动到此处即可添加',
  }
  if (key === 'file.remove') {
    const name = params?.name
    return `移除文件 ${typeof name === 'string' ? name : ''}`
  }
  if (key === 'file.retry') {
    const name = params?.name
    return `重试上传 ${typeof name === 'string' ? name : ''}`
  }
  if (key === 'image.remove') {
    const name = params?.name
    return `移除图片 ${typeof name === 'string' ? name : ''}`
  }
  if (key === 'attachment.dropDesc') {
    const count = params?.count
    const size = params?.size
    return `图片限制：最多 ${typeof count === 'number' ? String(count) : ''} 张，每张 ${typeof size === 'string' ? size : ''}`
  }
  return messages[key] ?? key
}) as ComposerAttachmentsProps['t']

function attachment(id: string, name = `${id}.png`): ComposerAttachment {
  return {
    kind: 'image',
    id: id as ComposerAttachment['id'],
    file: new File([Uint8Array.of(1)], name, { type: 'image/png' }),
    previewUrl: `blob:${id}`,
  }
}

function fileDraft(id: string, name = `${id}.pdf`): ComposerAttachment {
  return {
    kind: 'file',
    id: id as ComposerAttachment['id'],
    file: new File([Uint8Array.of(1, 2, 3)], name, { type: 'application/pdf' }),
  }
}

function props(overrides: Partial<ComposerAttachmentsOwnerProps> = {}): Parameters<typeof ComposerAttachments>[0] {
  return {
    attachments: [],
    canAcceptDrop: true,
    onAddFiles: () => {},
    onRemoveAttachment: () => {},
    uploads: {},
    onRetryFile: () => {},
    uploadFailureText: (reason: string) => `refused:${reason}`,
    t,
    ...overrides,
    readFileDrag: () => undefined,
  }
}

function renderComposer(element: ReactElement) {
  return render(element, { wrapper: ({ children }) => <div data-composer-card>{children}</div> })
}

function mountDropComposer(name: string, overrides: Partial<Parameters<typeof ComposerAttachments>[0]> = {}) {
  const onAddFiles = vi.fn()
  let current = { ...props({ onAddFiles }), ...overrides }
  const content = (input: typeof current) => <div data-composer-card data-testid={name} tabIndex={-1}>
    <textarea aria-label={`${name} draft`} readOnly={!input.canAcceptDrop} />
    <span data-testid={`${name}-child`} />
    <ComposerAttachments {...input} />
  </div>
  const view = render(content(current))
  return {
    view,
    onAddFiles,
    card: view.getByTestId(name),
    child: view.getByTestId(`${name}-child`),
    input: view.getByRole('textbox', { name: `${name} draft` }),
    rerender: (next: Partial<typeof current>) => {
      current = { ...current, ...next }
      view.rerender(content(current))
    },
  }
}

function fileTransfer(files: readonly File[] = []) {
  return { types: ['Files'], files, items: [], dropEffect: 'none' }
}

describe('ComposerAttachments', () => {
  it('accepts file drops anywhere on the document and keeps non-file drags native', () => {
    const onAddFiles = vi.fn()
    const view = renderComposer(<ComposerAttachments {...props({
      onAddFiles,
      dropLimits: { count: 20, size: '5MB' },
    })} />)

    expect(fireEvent.dragEnter(document.body, { dataTransfer: null })).toBe(true)
    const textTransfer = { types: ['text/plain'], files: [], dropEffect: 'none' }
    expect(fireEvent.dragEnter(document.body, { dataTransfer: textTransfer })).toBe(true)
    expect(fireEvent.dragOver(document.body, { dataTransfer: textTransfer })).toBe(true)
    expect(fireEvent.drop(document.body, { dataTransfer: textTransfer })).toBe(true)
    expect(view.queryByRole('status')).toBeNull()

    const image = attachment('dropped').file
    const dataTransfer = { types: ['Files'], files: [image], items: [], dropEffect: 'none' }
    expect(fireEvent.dragEnter(document.body, { dataTransfer })).toBe(false)
    expect(view.getByRole('status').textContent).toContain('文件或图片拖动到此处即可添加')
    expect(view.getByRole('status').textContent).toContain('图片限制：最多 20 张，每张 5MB')
    expect(fireEvent.dragOver(document.body, { dataTransfer })).toBe(false)
    expect(dataTransfer.dropEffect).toBe('copy')
    expect(fireEvent.drop(document.body, { dataTransfer })).toBe(false)
    expect(onAddFiles).toHaveBeenCalledWith([image], new Set())
    expect(view.queryByRole('status')).toBeNull()
  })

  it('reports dropped directories from the entry API beside the dropped files', () => {
    const onAddFiles = vi.fn()
    renderComposer(<ComposerAttachments {...props({ onAddFiles })} />)
    const folder = new File([], 'project')
    const note = new File([Uint8Array.of(1)], 'notes.md', { type: 'text/markdown' })
    const entry = (isDirectory: boolean | null, file: File) => ({
      kind: 'file', getAsFile: () => new File([], file.name), webkitGetAsEntry: () => (isDirectory === null ? null : { isDirectory }),
    })
    fireEvent.drop(document.body, {
      dataTransfer: {
        types: ['Files'],
        files: [folder, note],
        items: [entry(true, folder), entry(false, note), { kind: 'string', getAsFile: () => null }],
        dropEffect: 'none',
      },
    })
    expect(onAddFiles).toHaveBeenCalledWith([folder, note], new Set([folder]))
    // An entry API that answers nothing, or a browser without it, reports no directories.
    fireEvent.drop(document.body, {
      dataTransfer: {
        types: ['Files'],
        files: [note],
        items: [entry(null, note), { kind: 'file', getAsFile: () => note }, entry(true, folder)],
        dropEffect: 'none',
      },
    })
    expect(onAddFiles).toHaveBeenLastCalledWith([note], new Set())
  })

  it('tracks nested file drags and clears an aborted drag', () => {
    const view = renderComposer(<ComposerAttachments {...props()} />)
    const dataTransfer = { types: ['Files'], files: [], items: [], dropEffect: 'none' }
    fireEvent.dragLeave(document.body, {
      dataTransfer: { types: ['text/plain'], files: [], dropEffect: 'none' },
    })
    fireEvent.dragEnter(document.body, { dataTransfer })
    fireEvent.dragEnter(document.body, { dataTransfer })
    fireEvent.dragLeave(document.body, { dataTransfer, clientX: 5, clientY: 5 })
    expect(view.getByRole('status')).toBeTruthy()
    fireEvent.dragLeave(document.body, { dataTransfer, clientX: 5, clientY: 5 })
    expect(view.queryByRole('status')).toBeNull()
    fireEvent.dragEnter(document.documentElement, { dataTransfer })
    const leftViewport = new Event('dragleave', { bubbles: true, cancelable: true })
    Object.defineProperties(leftViewport, {
      dataTransfer: { value: dataTransfer },
      clientX: { value: -1 },
      clientY: { value: 5 },
    })
    fireEvent(document.documentElement, leftViewport)
    expect(view.queryByRole('status')).toBeNull()
    fireEvent.dragEnter(document.body, { dataTransfer })
    fireEvent.dragEnd(window, { dataTransfer })
    expect(view.queryByRole('status')).toBeNull()
  })

  it('shows a blocked drop without forwarding its files', () => {
    const onAddFiles = vi.fn()
    const view = renderComposer(<ComposerAttachments {...props({ canAcceptDrop: false, onAddFiles })} />)
    const image = attachment('blocked').file
    const dataTransfer = { types: ['Files'], files: [image], items: [], dropEffect: 'copy' }
    fireEvent.dragEnter(document.body, { dataTransfer })
    expect(view.getByRole('status').textContent).toBe('当前无法添加文件或图片')
    fireEvent.dragOver(document.body, { dataTransfer })
    expect(dataTransfer.dropEffect).toBe('none')
    fireEvent.drop(document.body, { dataTransfer })
    expect(onAddFiles).not.toHaveBeenCalled()
    expect(view.queryByRole('status')).toBeNull()
  })

  it('routes rail removal and closes previews on Escape or attachment removal', () => {
    const onRemoveAttachment = vi.fn()
    const image = attachment('draft-1', 'pixel.png')
    const initial = props({ attachments: [image], onRemoveAttachment })
    const view = renderComposer(<ComposerAttachments {...initial} />)

    fireEvent.click(view.getByRole('button', { name: '移除图片 pixel.png' }))
    expect(onRemoveAttachment).toHaveBeenCalledWith(image.id)
    fireEvent.click(view.getByTitle('查看原图'))
    expect(view.getByRole('dialog', { name: '原图预览' })).toBeTruthy()
    view.rerender(<ComposerAttachments {...props({ attachments: [], onRemoveAttachment })} />)
    expect(view.queryByRole('dialog', { name: '原图预览' })).toBeNull()

    view.rerender(<ComposerAttachments {...initial} />)
    fireEvent.click(view.getByTitle('查看原图'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(view.queryByRole('dialog', { name: '原图预览' })).toBeNull()
  })

  it('keeps images and files in pick order inside one attachment rail', () => {
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [attachment('first'), fileDraft('middle'), attachment('last')],
      uploads: {
        middle: {
          status: 'ready', receiptId: 'receipt-middle' as never,
          file: { attachmentId: 'file-middle' as never, name: 'middle.pdf', bytes: 3 },
        },
      },
    })} />)
    const rail = view.getByRole('group', { name: '待发送附件' })
    expect([...rail.children].map((child) => {
      const image = child.querySelector('img')
      return image?.getAttribute('alt') ?? child.querySelector('[title]')?.getAttribute('title')
    })).toEqual(['first.png', 'middle.pdf', 'last.png'])
    expect(view.queryByRole('group', { name: '待发送文件' })).toBeNull()
  })

  it('labels an unnamed attachment and its original-image preview', () => {
    const image = attachment('unnamed', '')
    const view = renderComposer(<ComposerAttachments {...props({ attachments: [image] })} />)
    expect(view.getByAltText('待发送图片')).toBeTruthy()
    fireEvent.click(view.getByTitle('查看原图'))
    expect(view.getByAltText('原图')).toBeTruthy()
  })
})

describe('ComposerAttachments image uploads', () => {
  it('shows image upload progress, retries a failed image, and explains one the Host refused', () => {
    const onRetryFile = vi.fn()
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [
        attachment('measured'), attachment('streaming'), attachment('failed'), attachment('refused'), attachment('ready'),
      ],
      uploads: {
        measured: { status: 'uploading', loaded: 1, total: 2 },
        streaming: { status: 'uploading', loaded: 3 },
        failed: { status: 'error', message: 'boom' },
        refused: { status: 'error', message: 'too wide', reason: 'IMAGE_DIMENSION_TOO_LARGE' },
        ready: { status: 'ready', receiptId: 'receipt-ready' as never },
      },
      onRetryFile,
    })} />)
    expect(view.container.querySelector('[style="width: 50%;"]')).toBeTruthy()
    expect(view.getAllByTitle('查看原图').map(button => button.getAttribute('aria-busy')))
      .toEqual(['true', 'true', 'false'])
    fireEvent.click(view.getByRole('button', { name: '重试上传 failed.png' }))
    expect(onRetryFile).toHaveBeenCalledWith('failed')
    // A refusal names its reason and offers neither retry nor preview; removal stays available.
    fireEvent.click(view.getByRole('button', { name: 'refused:IMAGE_DIMENSION_TOO_LARGE' }))
    expect(onRetryFile).toHaveBeenCalledTimes(1)
    expect(view.queryByRole('button', { name: '重试上传 refused.png' })).toBeNull()
    expect(view.getByRole('button', { name: '移除图片 refused.png' })).toBeTruthy()
    expect(view.queryByRole('dialog', { name: '原图预览' })).toBeNull()
  })

  it('explains a failed image on hover and pins a refusal on tap', () => {
    vi.useFakeTimers()
    try {
      const view = renderComposer(<ComposerAttachments {...props({
        attachments: [attachment('failed'), attachment('refused')],
        uploads: {
          failed: { status: 'error', message: 'boom' },
          refused: { status: 'error', message: 'too wide', reason: 'IMAGE_DIMENSION_TOO_LARGE' },
        },
      })} />)
      // The stubbed ResizeObserver never measures, so the bubble mounts unplaced and hidden.
      const bubble = () => view.queryByRole('tooltip', { hidden: true })
      const retry = view.getByRole('button', { name: '重试上传 failed.png' })
      fireEvent.pointerEnter(retry)
      expect(bubble()).toBeNull()
      act(() => { vi.advanceTimersByTime(300) })
      expect(bubble()?.textContent).toBe('上传失败，点击重试')
      fireEvent.pointerLeave(retry)
      expect(bubble()).toBeNull()

      const refused = view.getByRole('button', { name: 'refused:IMAGE_DIMENSION_TOO_LARGE' })
      fireEvent.click(refused)
      expect(bubble()?.textContent).toBe('refused:IMAGE_DIMENSION_TOO_LARGE')
      expect(refused.getAttribute('aria-describedby')).toBe(bubble()?.id)
      fireEvent.pointerLeave(refused)
      expect(bubble()?.textContent).toBe('refused:IMAGE_DIMENSION_TOO_LARGE')
    } finally {
      vi.useRealTimers()
    }
  })

  it('names an image without a file name in its preview, retry, and remove controls', () => {
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [attachment('pasted', ''), attachment('shown', '')],
      uploads: { pasted: { status: 'error', message: 'boom' } },
    })} />)
    expect(view.getByRole('button', { name: '重试上传 待发送图片' })).toBeTruthy()
    expect(view.getAllByRole('button', { name: '移除图片 待发送图片' })).toHaveLength(2)
    expect(view.getByAltText('待发送图片')).toBeTruthy()
  })
})

describe('ComposerAttachments file drafts', () => {
  it('renders uploading, ready, and failed cards with remove and retry affordances', () => {
    const onRemoveAttachment = vi.fn()
    const onRetryFile = vi.fn()
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [fileDraft('up'), fileDraft('ok'), fileDraft('bad')],
      uploads: {
        up: { status: 'uploading', loaded: 1, total: 4 },
        ok: {
          status: 'ready', receiptId: 'receipt-ok' as never,
          file: { attachmentId: 'file-ok' as never, name: 'ok.pdf', bytes: 3 },
        },
        bad: { status: 'error', message: 'boom' },
      },
      onRemoveAttachment,
      onRetryFile,
    })} />)
    const group = view.getByRole('group', { name: '待发送附件' })
    expect(group.textContent).toContain('上传中…')
    expect(view.container.querySelector('[style="width: 25%;"]')).toBeTruthy()
    expect(group.textContent).toContain('ok.pdf')
    expect(group.textContent).toContain('PDF 3B')
    expect(group.textContent).toContain('上传失败，点击重试')
    fireEvent.click(view.getByRole('button', { name: '重试上传 bad.pdf' }))
    expect(onRetryFile).toHaveBeenCalledWith('bad')
    fireEvent.click(view.getByRole('button', { name: '移除文件 ok.pdf' }))
    expect(onRemoveAttachment).toHaveBeenCalledWith('ok')
  })

  it('treats a draft without upload state as uploading and keeps retry separate from remove', () => {
    const onRetryFile = vi.fn()
    const onRemoveAttachment = vi.fn()
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [fileDraft('pending'), fileDraft('bad')],
      uploads: { bad: { status: 'error', message: 'boom' } },
      onRetryFile,
      onRemoveAttachment,
    })} />)
    expect(view.getByRole('group', { name: '待发送附件' }).textContent).toContain('上传中…')
    const retry = view.getByRole('button', { name: '重试上传 bad.pdf' })
    const remove = view.getByRole('button', { name: '移除文件 bad.pdf' })
    expect(retry.contains(remove)).toBe(false)
    fireEvent.click(remove)
    expect(onRemoveAttachment).toHaveBeenCalledWith('bad')
    expect(onRetryFile).not.toHaveBeenCalled()
    fireEvent.click(retry)
    expect(onRetryFile).toHaveBeenCalledWith('bad')
  })

  it('uses the localized file label when the browser supplies no name', () => {
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [fileDraft('unnamed', '')],
      uploads: {
        unnamed: {
          status: 'ready', receiptId: 'receipt-unnamed' as never,
          file: { attachmentId: 'file-unnamed' as never, name: 'file', bytes: 3 },
        },
      },
    })} />)
    const group = view.getByRole('group', { name: '待发送附件' })
    expect(group.textContent).toContain('文件')
    expect(group.textContent).toContain('3B')
  })

  it('uses the shared leading-dot suffix in ready-file metadata', () => {
    const view = renderComposer(<ComposerAttachments {...props({
      attachments: [fileDraft('env', '.env')],
      uploads: {
        env: {
          status: 'ready', receiptId: 'receipt-env' as never,
          file: { attachmentId: 'file-env' as never, name: '.env', bytes: 3 },
        },
      },
    })} />)
    expect(view.getByTitle('.env').textContent).toContain('ENV 3B')
  })
})

it('accepts internal file tokens only inside the composer without the full-page overlay', () => {
  const file = new File([Uint8Array.of(1, 2)], 'original.pdf', { type: 'application/pdf' })
  const onAddFiles = vi.fn()
  const view = renderComposer(<div data-composer-card data-testid="composer"><ComposerAttachments {...props({ onAddFiles })}
    readFileDrag={transfer => transfer.getData('application/x-game-agent-file') === 'token' ? file : undefined} /></div>)
  const data = new Map([['application/x-game-agent-file', 'token']])
  const transfer = {
    types: ['application/x-game-agent-file'], items: [], files: [],
    getData: (key: string) => data.get(key) ?? '',
  }
  fireEvent.dragEnter(document.body, { dataTransfer: transfer })
  fireEvent.dragOver(document.body, { dataTransfer: transfer })
  fireEvent.drop(document.body, { dataTransfer: transfer })
  expect(onAddFiles).not.toHaveBeenCalled()
  const target = view.getByTestId('composer')
  fireEvent.dragEnter(target, { dataTransfer: transfer })
  fireEvent.dragOver(target, { dataTransfer: transfer })
  expect(view.queryByText('文件或图片拖动到此处即可添加')).toBeNull()
  fireEvent.drop(target, { dataTransfer: transfer })
  expect(onAddFiles).toHaveBeenCalledExactlyOnceWith([file], new Set())
  data.set('application/x-game-agent-file', 'foreign')
  fireEvent.drop(target, { dataTransfer: transfer })
  expect(onAddFiles).toHaveBeenCalledOnce()
})

describe('ComposerAttachments document drop ownership', () => {
  it.each(['A', 'B'] as const)('routes an already-cancelled external drop only to target %s, not the focused peer', (name) => {
    const composers = { A: mountDropComposer('A'), B: mountDropComposer('B') }
    const target = composers[name]
    const peer = composers[name === 'A' ? 'B' : 'A']
    act(() => { peer.input.focus() })
    const file = fileDraft('targeted').file
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: fileTransfer([file]) })
    event.preventDefault()
    fireEvent(target.child, event)
    expect(target.onAddFiles).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(peer.onAddFiles).not.toHaveBeenCalled()
  })

  it.each(['A', 'B'] as const)('routes a blank external drop only to focused composer %s', (name) => {
    const composers = { A: mountDropComposer('A'), B: mountDropComposer('B') }
    const target = composers[name]
    const peer = composers[name === 'A' ? 'B' : 'A']
    act(() => { target.input.focus() })
    const file = fileDraft('focused').file
    fireEvent.drop(document.body, { dataTransfer: fileTransfer([file]) })
    expect(target.onAddFiles).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(peer.onAddFiles).not.toHaveBeenCalled()
  })

  it('retains the most recently focused composer after browser focus leaves its editor', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    act(() => { a.input.focus(); b.input.focus(); b.input.blur() })
    expect(document.activeElement).toBe(document.body)
    const file = fileDraft('recent').file
    fireEvent.drop(document.body, { dataTransfer: fileTransfer([file]) })
    expect(b.onAddFiles).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(a.onAddFiles).not.toHaveBeenCalled()
  })

  it.each(['A', 'B'] as const)('does not redirect a drop inside disabled, read-only composer %s to its accepting peer', (name) => {
    const composers = {
      A: mountDropComposer('A', { canAcceptDrop: name !== 'A' }),
      B: mountDropComposer('B', { canAcceptDrop: name !== 'B' }),
    }
    const target = composers[name]
    const peer = composers[name === 'A' ? 'B' : 'A']
    expect(target.input.hasAttribute('readonly')).toBe(true)
    act(() => { peer.input.focus() })
    const transfer = fileTransfer([fileDraft('blocked-target').file])
    fireEvent.drop(target.child, { dataTransfer: transfer })
    expect(target.onAddFiles).not.toHaveBeenCalled()
    expect(peer.onAddFiles).not.toHaveBeenCalled()
    fireEvent.dragOver(target.child, { dataTransfer: transfer })
    expect(transfer.dropEffect).toBe('none')
    act(() => { target.input.focus() })
    fireEvent.drop(document.body, { dataTransfer: transfer })
    expect(target.onAddFiles).not.toHaveBeenCalled()
    expect(peer.onAddFiles).not.toHaveBeenCalled()
  })

  it('blocks a blank drop when its recently focused owner becomes disabled, without choosing the accepting peer', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    act(() => { b.input.focus(); b.input.blur() })
    b.rerender({ canAcceptDrop: false })
    const transfer = fileTransfer([fileDraft('blocked-focus').file])
    fireEvent.drop(document.body, { dataTransfer: transfer })
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
    fireEvent.dragEnter(document.body, { dataTransfer: transfer })
    expect(b.view.getAllByRole('status').map(status => status.textContent)).toEqual(['当前无法添加文件或图片'])
    fireEvent.dragOver(document.body, { dataTransfer: transfer })
    expect(transfer.dropEffect).toBe('none')
  })

  it('refuses an ambiguous blank drop when neither of two mounted composers has held focus', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    expect(document.activeElement).toBe(document.body)
    const transfer = fileTransfer([fileDraft('unaddressed').file])
    expect(fireEvent.drop(document.body, { dataTransfer: transfer })).toBe(false)
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
    fireEvent.dragOver(document.body, { dataTransfer: transfer })
    expect(transfer.dropEffect).toBe('none')
    expect(a.view.queryByRole('status')).toBeNull()
  })

  it('uses the nearest composer occurrence for a nested target', () => {
    const addA = vi.fn()
    const addB = vi.fn()
    const view = render(<div data-composer-card>
      <ComposerAttachments {...props({ onAddFiles: addA })} />
      <div data-composer-card><ComposerAttachments {...props({ onAddFiles: addB })} /><span data-testid="nested-target" /></div>
    </div>)
    const file = fileDraft('nested').file
    fireEvent.drop(view.getByTestId('nested-target'), { dataTransfer: fileTransfer([file]) })
    expect(addB).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(addA).not.toHaveBeenCalled()
  })

  it('never falls back to focus for a target inside an unregistered composer card', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    act(() => { a.input.focus() })
    const foreign = render(<div data-composer-card><span data-testid="foreign-target" /></div>)
    fireEvent.drop(foreign.getByTestId('foreign-target'), { dataTransfer: fileTransfer([fileDraft('foreign').file]) })
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
  })

  it.each(['A', 'B'] as const)('resolves an internal image token only for targeted composer %s without a page overlay', (name) => {
    const file = attachment('original-token').file
    const readA = vi.fn(() => file)
    const readB = vi.fn(() => file)
    const composers = {
      A: mountDropComposer('A', { readFileDrag: readA }),
      B: mountDropComposer('B', { readFileDrag: readB }),
    }
    const target = composers[name]
    const peer = composers[name === 'A' ? 'B' : 'A']
    act(() => { peer.input.focus() })
    const transfer = {
      ...fileTransfer([new File([], 'browser-placeholder.png', { type: 'image/png' })]),
      types: [FILE_DRAG_TOKEN_TYPE, 'Files'],
      getData: (type: string) => type === FILE_DRAG_TOKEN_TYPE ? 'original-token' : '',
    }
    expect(fireEvent.drop(document.body, { dataTransfer: transfer })).toBe(true)
    expect(readA).not.toHaveBeenCalled()
    expect(readB).not.toHaveBeenCalled()
    fireEvent.dragEnter(target.child, { dataTransfer: transfer })
    fireEvent.dragOver(target.child, { dataTransfer: transfer })
    expect(target.view.queryByRole('status')).toBeNull()
    fireEvent.drop(target.child, { dataTransfer: transfer })
    expect(target.onAddFiles).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(peer.onAddFiles).not.toHaveBeenCalled()
    expect(name === 'A' ? readA : readB).toHaveBeenCalledExactlyOnceWith(transfer)
    expect(name === 'A' ? readB : readA).not.toHaveBeenCalled()
  })

  it('forwards directory metadata and the original File identities only to the targeted composer', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    const folder = new File([], 'project')
    const note = new File([Uint8Array.of(1)], 'notes.md', { type: 'text/markdown' })
    const transfer = {
      ...fileTransfer([folder, note]),
      items: [
        { kind: 'string' },
        { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: true }) },
        { kind: 'file', webkitGetAsEntry: () => ({ isDirectory: false }) },
      ],
    }
    fireEvent.drop(b.child, { dataTransfer: transfer })
    expect(b.onAddFiles).toHaveBeenCalledExactlyOnceWith([folder, note], new Set([folder]))
    expect(b.onAddFiles.mock.calls[0]?.[0][0]).toBe(folder)
    expect(b.onAddFiles.mock.calls[0]?.[0][1]).toBe(note)
    expect(a.onAddFiles).not.toHaveBeenCalled()
  })

  it('moves one drag overlay from the accepting target to a disabled target and clears it on drop', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B', { canAcceptDrop: false })
    const transfer = fileTransfer([fileDraft('overlay').file])
    fireEvent.dragEnter(a.child, { dataTransfer: transfer })
    expect(a.view.getAllByRole('status').map(status => status.textContent)).toEqual(['文件或图片拖动到此处即可添加'])
    fireEvent.dragEnter(b.child, { dataTransfer: transfer })
    expect(b.view.getAllByRole('status').map(status => status.textContent)).toEqual(['当前无法添加文件或图片'])
    fireEvent.drop(b.child, { dataTransfer: transfer })
    expect(b.view.queryByRole('status')).toBeNull()
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
  })

  it('shares one document listener set, releases an unmounted owner, and removes the listeners after the last unmount', () => {
    const addDocument = vi.spyOn(document, 'addEventListener')
    const removeDocument = vi.spyOn(document, 'removeEventListener')
    const addWindow = vi.spyOn(window, 'addEventListener')
    const removeWindow = vi.spyOn(window, 'removeEventListener')
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    const additions = () => addDocument.mock.calls.filter(([type]) => type === 'drop')
    const removals = () => removeDocument.mock.calls.filter(([type]) => type === 'drop')
    expect(additions()).toHaveLength(1)
    const documentTypes = ['focusin', 'dragenter', 'dragover', 'dragleave', 'drop']
    for (const type of documentTypes) expect(addDocument.mock.calls.filter(([event]) => event === type)).toHaveLength(1)
    expect(addWindow.mock.calls.filter(([type]) => type === 'dragend')).toHaveLength(1)
    act(() => { a.input.focus() })
    const transfer = fileTransfer([fileDraft('after-unmount').file])
    fireEvent.dragEnter(a.child, { dataTransfer: transfer })
    a.view.unmount()
    expect(removals()).toHaveLength(0)
    expect(b.view.queryByRole('status')).toBeNull()
    fireEvent.drop(document.body, { dataTransfer: transfer })
    expect(b.onAddFiles).toHaveBeenCalledExactlyOnceWith(transfer.files, new Set())
    expect(a.onAddFiles).not.toHaveBeenCalled()
    b.view.unmount()
    expect(removals()).toHaveLength(1)
    for (const type of documentTypes) {
      const installed = addDocument.mock.calls.filter(([event]) => event === type)
      const released = removeDocument.mock.calls.filter(([event]) => event === type)
      expect(released).toHaveLength(1)
      expect(released[0]?.[1]).toBe(installed[0]?.[1])
      expect(released[0]?.[2]).toBe(installed[0]?.[2])
    }
    expect(removals()[0]?.[1]).toBe(additions()[0]?.[1])
    expect(removeWindow.mock.calls.filter(([type]) => type === 'dragend')).toHaveLength(1)
    expect(fireEvent.drop(document.body, { dataTransfer: transfer })).toBe(true)
    const c = mountDropComposer('C')
    expect(additions()).toHaveLength(2)
    fireEvent.drop(document.body, { dataTransfer: transfer })
    expect(c.onAddFiles).toHaveBeenCalledExactlyOnceWith(transfer.files, new Set())
    expect(b.onAddFiles).toHaveBeenCalledOnce()
  })

  it('keeps focus ownership while reading the latest intake callback after a rerender', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    act(() => { b.input.focus(); b.input.blur() })
    const replacement = vi.fn()
    b.rerender({ onAddFiles: replacement })
    const file = fileDraft('new-callback').file
    fireEvent.drop(document.body, { dataTransfer: fileTransfer([file]) })
    expect(replacement).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
  })

  it.each(['hidden', 'inert'])('ignores a targeted %s composer rather than redirecting to its peer', (attribute) => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    b.card.setAttribute(attribute, '')
    act(() => { a.input.focus() })
    fireEvent.drop(b.child, { dataTransfer: fileTransfer([fileDraft('invisible').file]) })
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
  })

  it('uses the sole composer in the foreground modal for an otherwise unaddressed blank drop', () => {
    const a = mountDropComposer('A')
    const addB = vi.fn()
    render(<div role="dialog" aria-modal="true">
      <div data-composer-card><ComposerAttachments {...props({ onAddFiles: addB })} /></div>
    </div>)
    const file = fileDraft('foreground').file
    fireEvent.drop(document.body, { dataTransfer: fileTransfer([file]) })
    expect(addB).toHaveBeenCalledExactlyOnceWith([file], new Set())
    expect(a.onAddFiles).not.toHaveBeenCalled()
  })

  it('does not send blank or targeted drops to background composers behind a foreground modal', () => {
    const a = mountDropComposer('A')
    const b = mountDropComposer('B')
    act(() => { a.input.focus(); a.input.blur() })
    render(<div role="dialog" aria-modal="true"><button type="button">Modal action</button></div>)
    const transfer = fileTransfer([fileDraft('background').file])
    fireEvent.drop(document.body, { dataTransfer: transfer })
    fireEvent.drop(b.child, { dataTransfer: transfer })
    expect(a.onAddFiles).not.toHaveBeenCalled()
    expect(b.onAddFiles).not.toHaveBeenCalled()
  })
})
