/** Blank-session creation heading, optional brand contribution, and the shared runtime-environment selection control. */
// The composer remains in ConversationRoot so switching out of the blank-draft
// phase does not remount its textarea.

import type { ReactNode, RefObject } from 'react'
import { IconFolderCloseRegular, IconFolderOpenRegular, PickerTrigger } from '@game-agent/client-ui-primitives'
import { workspaceTitleOf } from '@game-agent/util-workspace-path'
import type { ConversationContentProps } from '../contract/slots.ts'
import css from './HeroShell.module.css'

/** The owner's locale seat type, passed to hero chrome as a plain prop. */
type HeroTranslate = ConversationContentProps['t']

/**
 * Basename label for the workspace chip (the shared derivation);
 * separator-only paths echo the raw cwd.
 * @param cwd - workspace directory path (non-empty).
 * @returns chip label.
 */
export function workspaceLabel(cwd: string): string {
  const base = workspaceTitleOf(cwd)
  return base !== '' ? base : cwd
}

/**
 * The workspace chip (folder + label + chevron), always interactive: before
 * the first message the workspace stays switchable — picking another one
 * moves the New Session flow to that workspace's blank session. Without a
 * label the chip renders its placeholder state: closed folder + the
 * "Choose workspace" call to action.
 * @param props.label - chip label (see {@link workspaceLabel}); omitted → placeholder.
 * @param props.menuOpen - menu expansion echo.
 * @param props.onClick - menu toggle.
 * @returns the chip button element.
 */
export function WorkspaceChip({ buttonRef, label, menuOpen = false, disabled = false, onClick, t }: {
  buttonRef?: RefObject<HTMLButtonElement>
  label?: string | undefined
  menuOpen?: boolean
  disabled?: boolean
  onClick?: () => void
  t: HeroTranslate
}) {
  return (
    <PickerTrigger
      ref={buttonRef}
      label={t('hero.environmentLabel')}
      value={label ?? t('hero.chooseWorkspace')}
      disabled={disabled}
      aria-label={t('hero.chooseWorkspace')}
      open={menuOpen}
      onClick={onClick}
      icon={label === undefined ? <IconFolderCloseRegular size={20} /> : <IconFolderOpenRegular size={20} />}
    />
  )
}

/** Hero chrome props; ConversationContent owns the runtime-environment and preset row. */
export interface HeroShellProps {
  /** The owner's locale seat, passed down as a plain prop. */
  t: HeroTranslate
  /** Authorized renderer for the hero brand-mark slot. */
  renderSlot: ConversationContentProps['renderSlot']
  /** Text shown instead of the default headline. */
  headline?: string | undefined
  navigation?: boolean
  /** Overlay content after the stack (modals). */
  children?: ReactNode
}

export function HeroShell({ t, renderSlot, headline, navigation = false, children }: HeroShellProps) {
  return (
    <div className={css.root}>
      <div className={css.stack}>
        <div className={css.headline}>
          {renderSlot('conversation.hero.brand.mark', { size: 34, className: css.mark })}
          <h1 className={css.titleGroup}>{headline ?? t('hero.headline')}</h1>
        </div>
        {headline === undefined && <p className={css.description}>{t('hero.description')}</p>}
        <div className={css.body}>
          {navigation && headline === undefined ? renderSlot('conversation.hero.navigation', {}) : null}
        </div>
      </div>
      {children}
    </div>
  )
}
