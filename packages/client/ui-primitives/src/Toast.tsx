/**
 * Top-center notification with localized actions, optional dismissal, and interaction-aware expiry.
 * Hold changes preserve elapsed active time rather than starting a new notification.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconCheckCircleOutlineRegular, IconCloseFillRegular } from './icons/index.tsx'
import css from './Toast.module.css'

/** Full-opacity hold before the fade starts, when the owner names none. */
const HOLD_MS = 3000
/** Fade duration. Must agree with the stylesheet's toast-fade duration. */
const FADE_MS = 1000

/**
 * Render a notification through a body portal so transformed ancestors cannot trap it.
 * Success uses a polite status announcement; other notices retain the alert role.
 * The owner's hold controls both the expiry timer and the stylesheet's fade delay.
 * Hold changes preserve elapsed active time instead of restarting either clock.
 * Pointer hover and focus inside the notice pause both clocks, preserving the remaining
 * lifetime rather than restarting it. Passive notices remain click-through; notices with
 * actions or a localized close label accept pointer input so people can read and act.
 * Parent rerenders do not extend the lifetime, and completion uses the latest callback once.
 * @param props.text - resolved notification copy; the owner passes localized text.
 * @param props.icon - optional leading glyph, ignored when success supplies its own check.
 * @param props.tone - success adds a circled check and a polite status announcement.
 * @param props.actions - localized inline labels, optional connective prefixes, and owner callbacks.
 * @param props.closeLabel - optional localized accessible name enabling the close button.
 * @param props.holdMs - full-opacity hold before the fade; defaults to 3000. Updates preserve elapsed active time.
 * @param props.anchor - optional element whose horizontal center the notification follows.
 * @param props.onDone - called once on dismissal or expiry; the owner unmounts the notification.
 * @returns the floating notification.
 */
export function Toast({ text, icon, tone, anchor, holdMs = HOLD_MS, actions, closeLabel, onDone }: {
  text: string
  icon?: ReactNode
  tone?: 'success'
  anchor?: HTMLElement | null
  holdMs?: number
  actions?: readonly { label: string; prefix?: string; onClick: () => void }[]
  closeLabel?: string
  onDone: () => void
}) {
  const latestOnDone = useRef(onDone)
  useLayoutEffect(() => { latestOnDone.current = onDone }, [onDone])
  const completed = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const elapsedMs = useRef(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const [pointerInside, setPointerInside] = useState(false)
  const [focusInside, setFocusInside] = useState(false)
  const paused = pointerInside || focusInside
  const interactive = closeLabel !== undefined || (actions?.length ?? 0) > 0
  useLayoutEffect(() => {
    // Removing a focused action does not dispatch blur, so reconcile after child updates.
    if (focusInside && !rootRef.current?.contains(document.activeElement)) setFocusInside(false)
  })
  const complete = useCallback(() => {
    if (completed.current) return
    completed.current = true
    if (timer.current !== null) clearTimeout(timer.current)
    timer.current = null
    latestOnDone.current()
  }, [])
  useEffect(() => {
    if (paused || completed.current) return
    const started = performance.now()
    const remainingMs = Math.max(0, holdMs + FADE_MS - elapsedMs.current)
    timer.current = setTimeout(complete, remainingMs)
    return () => {
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = null
      elapsedMs.current += performance.now() - started
    }
  }, [holdMs, paused, complete])
  // Anchor geometry changes only on resize; ordinary parent renders leave the placement stable.
  const [left, setLeft] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (anchor == null) return
    const measure = (): void => {
      const rect = anchor.getBoundingClientRect()
      setLeft(rect.left + rect.width / 2)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => { window.removeEventListener('resize', measure) }
  }, [anchor])
  return createPortal(
    <div
      ref={rootRef}
      className={[css.toast, interactive && css.interactive].filter(Boolean).join(' ')}
      role={tone === 'success' ? 'status' : 'alert'}
      aria-atomic="true"
      onPointerEnter={event => { if (event.pointerType !== 'touch') setPointerInside(true) }}
      onPointerLeave={event => { if (event.pointerType !== 'touch') setPointerInside(false) }}
      onFocusCapture={() => { setFocusInside(true) }}
      onBlurCapture={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocusInside(false)
      }}
      style={{
        ...left === null ? {} : { left },
        animationPlayState: paused ? 'paused' : 'running',
        '--game-agent-toast-hold': `${String(holdMs)}ms`,
      } as CSSProperties}
    >
      {tone === 'success'
        ? <span className={`${css.icon} ${css.success}`} aria-hidden><IconCheckCircleOutlineRegular size={18} /></span>
        : icon !== undefined && <span className={css.icon} aria-hidden>{icon}</span>}
      <span className={css.text}>
        {text}
        {actions?.map(action => (
          <Fragment key={action.label}>
            {action.prefix}
            <button type="button" className={css.action} onClick={action.onClick}>
              {action.label}
            </button>
          </Fragment>
        ))}
      </span>
      {closeLabel !== undefined && <button type="button" className={css.close} aria-label={closeLabel}
        title={closeLabel} onClick={complete}><IconCloseFillRegular size={14} /></button>}
    </div>,
    document.body,
  )
}
