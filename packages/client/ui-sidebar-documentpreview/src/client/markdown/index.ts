/** Builtin Markdown metadata and keyed document-body registration. */
import type { Context } from '@game-agent/kernel'
import type {} from '../index.ts'
import type { DocumentPreviewDefinition } from '../document/registry.ts'
import { MarkdownBody, type MarkdownBodyInjected, type ReadMarkdownImage } from './MarkdownBody.tsx'
import { MARKDOWN_IMAGE_BYTE_LIMIT } from './path-images.ts'
import { en, ja, es, fr, de, ru, pt, zh } from './locales.ts'

export type { MarkdownBodyInjected, ReadMarkdownImage } from './MarkdownBody.tsx'

/** Implementation identity shared by metadata and the document slot. */
export const MARKDOWN_BODY_ID = '@game-agent/client-ui-sidebar-documentpreview/markdown'

/**
 * Describe the Markdown implementation without taking ownership of loading.
 * @param title - locale-owned implementation name.
 * @returns builtin Markdown registration metadata.
 */
export function markdownDefinition(title: () => string): DocumentPreviewDefinition {
  return { id: MARKDOWN_BODY_ID, extensions: ['md', 'markdown'], priority: 'builtin', title, loading: 'text-pages', wrap: false }
}

/**
 * Register locale, metadata, and the document body for the owning plugin lifetime.
 * @param ctx - plugin context carrying locale, document registry, and slots.
 */
export function apply(ctx: Context): void {
  const t = ctx.locale.bind('documentMarkdown')
  const readImage: ReadMarkdownImage = (file, destination, signal) => ctx.remote.workspaceFiles.readBytes(
    file.sessionId, destination,
    { baseFile: file.path, workspaceOnly: true, range: { length: MARKDOWN_IMAGE_BYTE_LIMIT } }, signal,
  )
  ctx.effect(() => ctx.locale.register('documentMarkdown', { zh, en, ja, es, fr, de, ru, pt }), 'document-markdown: dictionaries')
  ctx.effect(() => ctx.documentPreviews.register(markdownDefinition(() => t('viewer.label'))), 'document-markdown: metadata')
  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.document', () => ctx.slots.register(
    {
      name: 'sidebar.right.tab.document', key: MARKDOWN_BODY_ID, locale: 'documentMarkdown',
      inject: (): MarkdownBodyInjected => ({ readImage }),
    }, MarkdownBody,
  )), 'document-markdown: body')
}
