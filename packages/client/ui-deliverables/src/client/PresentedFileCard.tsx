/** One declared deliverable file card with Sidebar preview, native-open controls, and context-menu actions. */
import type { ContextMenuTriggerProps } from '@game-agent/client-ui-context-menu/client'
import type { ReactNode } from 'react'
import { resolveWorkspacePath } from '@game-agent/util-workspace-path'
import { FileTypeIcon, fileExtension, IconFolderOpenOutlineRegular } from '@game-agent/client-ui-primitives'
import type { PropsLocale, SlotMap } from '@game-agent/client-ui-slots'
import type {} from './file-actions.ts'
import type { PresentedHost } from '../presented.ts'
import type { PresentedOpenPhase } from './present-open.ts'
import { basename, type PresentedPath } from './turn-deliverables.ts'
import type { NS } from './locales.ts'
import css from './Deliverables.module.css'

/** Local fallback when no plugin contributes a native file-action control. */
export function NativeFileActions({ available, pending, onAction, t }:
  SlotMap['deliverables.file.actions']['owner'] & PropsLocale<typeof NS>) {
  if (!available) return null
  return <span className={css.nativeActions}>
    <button type="button" className={css.nativeOpen} disabled={pending} aria-busy={pending}
      onClick={() => { void onAction('open') }}>{t('presented.openOnHost')}</button>
    <button type="button" className={css.nativeReveal} disabled={pending}
      aria-label={t('presented.revealOnHost')} title={t('presented.revealOnHost')}
      onClick={() => { void onAction('reveal') }}><IconFolderOpenOutlineRegular size={16} /></button>
  </span>
}

function cardDescription(description: string | undefined, fallback: string): string {
  let trimmed = description?.trim()
  if (trimmed === undefined || trimmed === '') return fallback
  const closing = trimmed.at(-1)
  if (closing === ')' || closing === '）') {
    const opening = closing === ')' ? '(' : '（'
    const start = trimmed.lastIndexOf(opening)
    if (start >= 0 && trimmed.indexOf(closing, start + 1) === trimmed.length - 1) trimmed = trimmed.slice(0, start).trimEnd()
  }
  return trimmed === '' ? fallback : trimmed
}

/**
 * Render independent file actions without nesting buttons inside a clickable card.
 * @param props - durable file metadata, Sidebar preview, Host capabilities, gesture status, and localized copy.
 * @returns the file card and its anchored action menu.
 */
export function PresentedFileCard({ file, cwd, phase, host, onPreview, contextMenuProps, actions, t }: {
  file: PresentedPath
  cwd: string | undefined
  phase: PresentedOpenPhase | undefined
  host: PresentedHost | null
  onPreview: () => void
  contextMenuProps: ContextMenuTriggerProps
  actions: ReactNode
} & PropsLocale<typeof NS>) {
  const reveal = host?.fileManager ?? 'directory'
  const name = basename(file.path)
  const metadata = fileExtension(name).toUpperCase() || t('presented.file')
  const status = phase === undefined
    ? cardDescription(file.description, metadata)
    : t(reveal === 'directory' && phase === 'revealing' ? 'presented.directoryOpening'
      : reveal === 'directory' && phase === 'revealError' ? 'presented.directoryError' : `presented.${phase}`)
  return <div className={css.file} data-presented-file>
    <button type="button" className={css.cardPreview} title={resolveWorkspacePath(cwd, file.path)}
      aria-label={t('presented.previewCard', { name: file.path })} onClick={onPreview}
      {...contextMenuProps} />
    <span className={css.fileIcon}><FileTypeIcon path={file.path} size={20} /></span>
    <div className={css.fileBody}>
      <div className={css.details}>
        <span className={css.fileName}>{name}</span>
        <span className={css.description} data-presented-description role={phase === undefined ? undefined : 'status'}
          data-error={phase === 'error' || phase === 'revealError' || phase === 'nativeUnavailable' ? true : undefined}>
          <span className={css.secondaryText}>
            {status}
          </span>
          <span className={css.previewHint}>{t('presented.preview')}</span>
        </span>
      </div>
      <div className={css.actions}>{actions}</div>
    </div>
  </div>
}
