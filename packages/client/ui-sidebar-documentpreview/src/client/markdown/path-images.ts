/** Bounded, cancellable Markdown image loading through workspace-confined Remote reads. */
import { useEffect, useMemo, useReducer } from 'react'
import type { MarkdownPathImages } from '@game-agent/client-ui-primitives'
import { sessionFileAddress } from '@game-agent/util-workspace-path'
import { previewResourceAddress, type SessionFile } from '../rpc.ts'
import type { ReadMarkdownImage } from './MarkdownBody.tsx'

export const MARKDOWN_IMAGE_BYTE_LIMIT = 2 * 1024 * 1024
const MAX_IMAGES = 16
const MAX_CONCURRENT_IMAGES = 2
const TOTAL_IMAGE_BYTE_LIMIT = 32 * 1024 * 1024

const IMAGE_MEDIA_TYPES = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
} as const

export interface MarkdownImageDestination {
  readonly path: string
  readonly mediaType: typeof IMAGE_MEDIA_TYPES[keyof typeof IMAGE_MEDIA_TYPES]
}

export function markdownImageDestination(destination: string): MarkdownImageDestination | undefined {
  const end = destination.search(/[?#]/u)
  let path: string
  try {
    path = decodeURIComponent(end === -1 ? destination : destination.slice(0, end))
  } catch {
    return undefined
  }
  if (path.length === 0 || /^[/\\]{2}/u.test(path) || /[\u0000-\u001f\u007f]/u.test(path)) return undefined
  if (!/^[a-z]:[/\\]/iu.test(path) && /^[a-z][a-z\d+.-]*:/iu.test(path)) return undefined
  const suffix = /\.([a-z\d]+)$/iu.exec(path)?.[1]?.toLowerCase()
  if (suffix === undefined || !Object.hasOwn(IMAGE_MEDIA_TYPES, suffix)) return undefined
  return { path, mediaType: IMAGE_MEDIA_TYPES[suffix as keyof typeof IMAGE_MEDIA_TYPES] }
}

interface ImageEntry extends MarkdownImageDestination {
  state: 'pending' | 'loading' | 'ready' | 'failed'
  url: string | undefined
}

interface MarkdownImageOwner {
  readonly file: SessionFile
  readonly sourcePath: string | undefined
  readonly version: string | undefined
  readonly text: string
  readonly enabled: boolean
  readonly signal: AbortSignal
  readonly readImage: ReadMarkdownImage
  readonly addResource: (address: string) => void
  readonly setResources: (addresses: readonly string[]) => void
}

export function useMarkdownPathImages({
  file, sourcePath, version, text, enabled, signal, readImage, addResource, setResources,
}: MarkdownImageOwner): MarkdownPathImages {
  const [revision, refresh] = useReducer((value: number) => value + 1, 0)
  const cache = useMemo(() => ({
    entries: new Map<string, ImageEntry>(),
    pump: undefined as (() => void) | undefined,
  }), [file, sourcePath, version, text, enabled, signal, readImage, addResource, setResources])
  const pathImages = useMemo<MarkdownPathImages>(() => ({
    resolve(destination) {
      if (!enabled || signal.aborted) return undefined
      const image = markdownImageDestination(destination)
      if (image === undefined) return undefined
      let entry = cache.entries.get(image.path)
      if (entry === undefined && cache.entries.size < MAX_IMAGES) {
        entry = { ...image, state: 'pending', url: undefined }
        cache.entries.set(image.path, entry)
      }
      return entry?.state === 'ready' ? entry.url : undefined
    },
  }), [cache, revision, enabled, signal])

  useEffect(() => {
    setResources([])
    if (!enabled || signal.aborted) return
    const controller = new AbortController()
    let disposed = false
    let running = 0
    let reservedBytes = 0
    const active = (): boolean => !disposed && !signal.aborted && !controller.signal.aborted
    const load = async (entry: ImageEntry): Promise<void> => {
      try {
        const result = await readImage(file, entry.path, controller.signal)
        if (!active()) return
        entry.state = 'failed'
        if (!result.ok) return
        const value = result.value
        if (!value.eof || value.offset !== 0 || value.data.byteLength === 0
          || value.data.byteLength > MARKDOWN_IMAGE_BYTE_LIMIT
          || (value.bytes !== undefined && value.bytes !== value.data.byteLength)) return
        const url = URL.createObjectURL(new Blob([value.data], { type: entry.mediaType }))
        if (!active()) {
          URL.revokeObjectURL(url)
          return
        }
        entry.url = url
        entry.state = 'ready'
        addResource(previewResourceAddress(sessionFileAddress(file.sessionId, value.absolutePath)))
        refresh()
      } catch {
        if (active()) entry.state = 'failed'
      } finally {
        running--
        if (active()) pump()
      }
    }
    const pump = (): void => {
      if (!active()) return
      for (const entry of cache.entries.values()) {
        if (running >= MAX_CONCURRENT_IMAGES) break
        if (entry.state !== 'pending') continue
        if (reservedBytes + MARKDOWN_IMAGE_BYTE_LIMIT > TOTAL_IMAGE_BYTE_LIMIT) {
          entry.state = 'failed'
          continue
        }
        reservedBytes += MARKDOWN_IMAGE_BYTE_LIMIT
        entry.state = 'loading'
        running++
        void load(entry)
      }
    }
    const dispose = (): void => {
      if (disposed) return
      disposed = true
      controller.abort()
      cache.pump = undefined
      for (const entry of cache.entries.values()) {
        if (entry.url !== undefined) URL.revokeObjectURL(entry.url)
        entry.url = undefined
        entry.state = 'pending'
      }
      setResources([])
    }
    const abort = (): void => {
      dispose()
      refresh()
    }
    cache.pump = pump
    signal.addEventListener('abort', abort, { once: true })
    pump()
    return () => {
      signal.removeEventListener('abort', abort)
      dispose()
    }
  }, [cache, file, enabled, signal, readImage, addResource, setResources])

  useEffect(() => { cache.pump?.() })
  return pathImages
}
