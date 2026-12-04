/** One retained Markdown renderer over the document owner's accumulated text. */
import { lazy, Suspense, useMemo } from 'react'
import type { ReactNode } from 'react'
import { MarkdownDelegateProvider, MarkdownText, useMarkdownDelegate, type MarkdownLabels } from '@game-agent/client-ui-primitives'
import type { RemoteResult } from '@game-agent/api-remotes/client'
import type { PropsLocale } from '@game-agent/client-ui-slots'
import type { DocumentPreviewProps } from '../document/contract.ts'
import { hostFileOf, previewResourceAddress, type DocumentFileBytes, type SessionFile } from '../rpc.ts'
import { splitFrontmatter } from './frontmatter.ts'
import type { FrontmatterFieldsProps } from './frontmatter-fields.tsx'
import { useMarkdownPathImages } from './path-images.ts'
import type {} from './locales.ts'
import css from './MarkdownBody.module.css'

/** Show the verbatim frontmatter when the field-list chunk cannot load. */
function FrontmatterFallback({ fallback }: FrontmatterFieldsProps): ReactNode {
  return fallback
}

const FrontmatterFields = lazy(() => import('./frontmatter-fields.tsx').then(
  module => ({ default: module.FrontmatterFields }),
  // The failed chunk only removes the field layout; the body and verbatim metadata stay usable.
  () => ({ default: FrontmatterFallback }),
))

export type ReadMarkdownImage = (
  file: SessionFile,
  destination: string,
  signal: AbortSignal,
) => Promise<RemoteResult<DocumentFileBytes>>

export interface MarkdownBodyInjected {
  readonly readImage: ReadMarkdownImage
}

/** Standard document inputs and this implementation's locale. */
export type MarkdownBodyProps = DocumentPreviewProps & PropsLocale<'documentMarkdown'> & MarkdownBodyInjected

/**
 * Render one accumulated document; EOF completes the primitive's full parse.
 * A leading YAML frontmatter block renders as a field list instead of Markdown; its
 * verbatim source stands in while the field-list chunk loads or when it fails.
 * @param props - owner-loaded contents and localized primitive labels.
 * @returns Markdown content, or nothing for a non-text delivery.
 */
export function MarkdownBody({
  content, resourceAddress, useResource, useTabInfo, readImage, addResource, setResources, t,
}: MarkdownBodyProps): ReactNode {
  const metadata = useResource<'file'>(previewResourceAddress(resourceAddress))
  const file = useMemo(() => hostFileOf(resourceAddress), [resourceAddress])
  const { tab } = useTabInfo()
  const delegate = useMarkdownDelegate()
  const text = content.kind === 'text' ? content.text : ''
  const split = useMemo(() => splitFrontmatter(text), [text])
  const pathImages = useMarkdownPathImages({
    file, sourcePath: metadata.value?.absolutePath, version: metadata.value?.version, text,
    enabled: content.kind === 'text' && content.eof && metadata.status === 'live' && metadata.failure === undefined,
    signal: tab.signal, readImage, addResource, setResources,
  })
  const copyLabel = t('code.copy')
  const copiedLabel = t('code.copied')
  const footnotes = t('footnotes')
  const codeLabel = t('codeBlock.title')
  const wrapLabel = t('codeBlock.wrap')
  const unwrapLabel = t('codeBlock.unwrap')
  const labels = useMemo<MarkdownLabels>(() => ({
    code: { copyLabel, copiedLabel, toolbarLabels: { codeLabel, wrapLabel, unwrapLabel } }, footnotes,
  }), [copyLabel, copiedLabel, footnotes, codeLabel, wrapLabel, unwrapLabel])
  if (content.kind !== 'text') return null
  return (
    <div className={css.document} data-document-markdown>
      {split === undefined ? null : <FrontmatterBox source={split.source} />}
      <MarkdownDelegateProvider {...delegate} fileImages={undefined}>
        <MarkdownText text={split?.body ?? text} streaming={!content.eof} labels={labels} pathImages={pathImages} omitHtml />
      </MarkdownDelegateProvider>
    </div>
  )
}

/**
 * Frame one frontmatter block and choose its field list or verbatim source.
 * @param props - YAML between the frontmatter delimiters.
 * @returns the metadata box; it collapses when the document has no content.
 */
function FrontmatterBox({ source }: { source: string }): ReactNode {
  const verbatim = <pre className={css.frontmatterSource}>{source}</pre>
  return (
    <div className={css.frontmatter} data-document-frontmatter>
      <Suspense fallback={verbatim}><FrontmatterFields source={source} fallback={verbatim} /></Suspense>
    </div>
  )
}
