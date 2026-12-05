/** Labeled selection trigger with shared geometry, current-value accessibility, and native menu activation. */
import { forwardRef, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import clsx from 'clsx'
import { IconChevronDownOutlineRegular } from './icons/index.tsx'
import { StateDot } from './StateDot.tsx'
import css from './PickerTrigger.module.css'

/** Selection chrome only; the feature owner supplies options, loading state, and the menu. */
export type PickerTriggerProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-expanded' | 'aria-haspopup'> & {
  /** Localized field name, distinct from its selected value. */
  label: string
  /** Current selection or localized loading/empty text. */
  value: string
  /** Decorative leading glyph from the shared icon family. */
  icon?: ReactNode
  /** Menu expansion; omitted for a non-menu action such as reloading failed options. */
  open?: boolean | undefined
  /** An in-flight selection locks the trigger without changing its dimensions. */
  busy?: boolean
}

/**
 * Render a labeled selection control while preserving its native button ref and keyboard behavior.
 * @param props - Field copy, owner-controlled expansion, and native button attributes.
 * @param ref - The native button used by the owner's menu for anchoring and focus return.
 * @returns A trigger whose accessible description includes its complete current value.
 */
export const PickerTrigger = forwardRef<HTMLButtonElement, PickerTriggerProps>(function PickerTrigger({
  label, value, icon, open, busy = false, disabled = false, className, onKeyDown,
  'aria-label': ariaLabel, 'aria-describedby': describedBy, ...button
}, ref) {
  const valueId = useId()
  return (
    <button {...button} ref={ref} type="button" className={clsx(css.trigger, className)}
      disabled={disabled || busy} aria-label={ariaLabel ?? label}
      aria-describedby={[describedBy, valueId].filter(Boolean).join(' ')}
      aria-haspopup={open === undefined ? undefined : 'menu'} aria-expanded={open}
      aria-busy={busy || undefined}
      onKeyDown={event => {
        onKeyDown?.(event)
        if (!event.defaultPrevented && !disabled && !busy && open === false
          && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault()
          event.currentTarget.click()
        }
      }}>
      {icon !== undefined && <span className={css.icon} aria-hidden="true">{icon}</span>}
      <span className={css.content}>
        <span className={css.label}>{label}</span>
        <span id={valueId} className={css.value} title={value}>{value}</span>
      </span>
      <span className={css.trailing} aria-hidden="true">
        {busy ? <StateDot state="ongoing" /> : open === undefined ? null : <IconChevronDownOutlineRegular size={14} />}
      </span>
    </button>
  )
})
