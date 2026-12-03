/** Elect one mounted composer card to receive a document-level file drop. */
import { modalSelector } from '@game-agent/client-ui-primitives'
import { FILE_DRAG_TOKEN_TYPE } from '@game-agent/util-file-drag'
import type { ComposerAttachmentsProps } from '@game-agent/client-ui-conversation/client'

/**
 * Members of a drop that are directories. The `File` a directory drop yields
 * is indistinguishable from an empty file, so the entry API is the only
 * source of that fact; browsers without it report no directories.
 */
function droppedDirectories(dataTransfer: DataTransfer, files: readonly File[]): ReadonlySet<File> {
  const directories = new Set<File>()
  let fileIndex = 0
  for (const item of dataTransfer.items) {
    if (item.kind !== 'file') continue
    const file = files[fileIndex++]
    if (typeof item.webkitGetAsEntry !== 'function') continue
    if (item.webkitGetAsEntry()?.isDirectory !== true) continue
    if (file !== undefined) directories.add(file)
  }
  return directories
}

interface DropView {
  readonly card: HTMLElement
  readonly canAcceptDrop: () => boolean
  readonly onAddFiles: ComposerAttachmentsProps['onAddFiles']
  readonly dragDepth: { current: number }
  readonly setDragActive: (active: boolean) => void
  readonly readFileDrag: (transfer: DataTransfer) => File | undefined
}

type DocumentDropRegistry = (view: DropView) => () => void

const documentDropRegistries = new WeakMap<Document, DocumentDropRegistry>()

function composerCard(target: EventTarget | null): HTMLElement | null {
  const node = target as Node | null
  const element = node?.nodeType === 1 ? node as Element : node?.parentElement
  return element?.closest<HTMLElement>('[data-composer-card]') ?? null
}

function createDocumentDropRegistry(document: Document): DocumentDropRegistry {
  const views = new Set<DropView>()
  const viewport = document.defaultView
  let focused: DropView | undefined
  let dragOwner: DropView | undefined

  const dropOwner = (target: EventTarget | null, internal: boolean): DropView | undefined => {
    const foreground = [...document.querySelectorAll(modalSelector)].at(-1)
    const candidates = [...views].filter(view => view.card.isConnected
      && view.card.closest('[inert], [hidden]') === null
      && (foreground === undefined || foreground.contains(view.card)))
    const card = composerCard(target)
    if (card !== null) return candidates.find(view => view.card === card)
    if (internal) return undefined
    const focusedCard = composerCard(document.activeElement)
    if (focusedCard !== null) return candidates.find(view => view.card === focusedCard)
    if (focused !== undefined && candidates.includes(focused)) return focused
    return candidates.length === 1 ? candidates[0] : undefined
  }
  const reset = (): void => {
    if (dragOwner === undefined) return
    dragOwner.dragDepth.current = 0
    dragOwner.setDragActive(false)
    dragOwner = undefined
  }
  const selectDragOwner = (owner: DropView | undefined): void => {
    if (dragOwner !== owner) reset()
    dragOwner = owner
  }
  const fileTransfer = (event: globalThis.DragEvent): DataTransfer | null => {
    const dataTransfer = event.dataTransfer
    return dataTransfer === null || (!dataTransfer.types.includes('Files') && !dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE))
      ? null : dataTransfer
  }
  const onFocusIn = (event: FocusEvent): void => {
    const card = composerCard(event.target)
    const view = [...views].find(view => view.card === card)
    if (view !== undefined) focused = view
  }
  const onDragEnter = (event: globalThis.DragEvent): void => {
    const dataTransfer = fileTransfer(event)
    if (dataTransfer === null) return
    const internal = dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)
    const owner = dropOwner(event.target, internal)
    if (internal && owner === undefined) return
    event.preventDefault()
    selectDragOwner(owner)
    if (owner === undefined) return
    owner.dragDepth.current += 1
    owner.setDragActive(!internal)
  }
  const onDragOver = (event: globalThis.DragEvent): void => {
    const dataTransfer = fileTransfer(event)
    if (dataTransfer === null) return
    const internal = dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)
    const owner = dropOwner(event.target, internal)
    if (internal && owner === undefined) return
    event.preventDefault()
    selectDragOwner(owner)
    if (owner !== undefined) owner.setDragActive(!internal)
    dataTransfer.dropEffect = owner?.canAcceptDrop() === true ? 'copy' : 'none'
  }
  const onDragLeave = (event: globalThis.DragEvent): void => {
    const dataTransfer = fileTransfer(event)
    if (dataTransfer === null) return
    const leftViewport = event.clientX <= 0 || event.clientY <= 0
      || (viewport !== null && (event.clientX >= viewport.innerWidth || event.clientY >= viewport.innerHeight))
    if ((event.target === document.documentElement || event.target === document.body) && leftViewport) {
      reset()
      return
    }
    const owner = dropOwner(event.target, dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE))
    if (owner === undefined || owner !== dragOwner) return
    owner.dragDepth.current = Math.max(0, owner.dragDepth.current - 1)
    if (owner.dragDepth.current === 0) reset()
  }
  const onDrop = (event: globalThis.DragEvent): void => {
    const dataTransfer = fileTransfer(event)
    if (dataTransfer === null) return
    const internal = dataTransfer.types.includes(FILE_DRAG_TOKEN_TYPE)
    const owner = dropOwner(event.target, internal)
    reset()
    if (internal && owner === undefined) return
    event.preventDefault()
    if (owner?.canAcceptDrop() !== true) return
    const image = internal ? owner.readFileDrag(dataTransfer) : undefined
    const files = image === undefined ? [...dataTransfer.files] : [image]
    if (files.length > 0) owner.onAddFiles(files, droppedDirectories(dataTransfer, files))
  }
  document.addEventListener('focusin', onFocusIn, true)
  document.addEventListener('dragenter', onDragEnter)
  document.addEventListener('dragover', onDragOver)
  document.addEventListener('dragleave', onDragLeave)
  document.addEventListener('drop', onDrop)
  viewport?.addEventListener('dragend', reset)

  return (view) => {
    views.add(view)
    if (composerCard(document.activeElement) === view.card) focused = view
    return () => {
      if (!views.delete(view)) return
      if (focused === view) focused = undefined
      if (dragOwner === view) reset()
      if (views.size > 0) return
      document.removeEventListener('focusin', onFocusIn, true)
      document.removeEventListener('dragenter', onDragEnter)
      document.removeEventListener('dragover', onDragOver)
      document.removeEventListener('dragleave', onDragLeave)
      document.removeEventListener('drop', onDrop)
      viewport?.removeEventListener('dragend', reset)
      documentDropRegistries.delete(document)
    }
  }
}

/**
 * Register a mounted attachment view in its composer's document drop router.
 * @param card - mounted composer containing the attachment view and editor.
 * @param canAcceptDrop - read the current gate; refusal never redirects to another view.
 * @param onAddFiles - add the dropped files to this view's draft.
 * @param dragDepth - nested drag counter owned by this view.
 * @param setDragActive - publish the view's drop invitation state.
 * @param readFileDrag - resolve the original file without caching a cross-Session copy.
 * @returns unregister this view; the last view also removes the document listeners.
 */
export function installDocumentDropEvents(
  card: HTMLElement,
  canAcceptDrop: () => ComposerAttachmentsProps['canAcceptDrop'],
  onAddFiles: ComposerAttachmentsProps['onAddFiles'],
  dragDepth: { current: number },
  setDragActive: (active: boolean) => void,
  readFileDrag: (transfer: DataTransfer) => File | undefined,
): () => void {
  const document = card.ownerDocument
  let registry = documentDropRegistries.get(document)
  if (registry === undefined) {
    registry = createDocumentDropRegistry(document)
    documentDropRegistries.set(document, registry)
  }
  return registry({ card, canAcceptDrop, onAddFiles, dragDepth, setDragActive, readFileDrag })
}
