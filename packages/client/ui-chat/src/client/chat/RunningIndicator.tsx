/** Decorative running mark for the Chat status: an arc turning over a faint ring, drawn in the text color. */
import css from './ChatView.module.css'

/**
 * Render the running mark. CSS turns the arc; reduced motion leaves it still.
 * @returns the icon box with its svg.
 */
export function RunningIndicator() {
  return (
    <span className={css.runningIcon} aria-hidden="true">
      <svg className={css.runningArc} width="100%" height="100%" viewBox="0 0 16 16" fill="none">
        <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeOpacity={0.25} strokeWidth={1.5} />
        <path d="M8 2.5a5.5 5.5 0 0 1 5.5 5.5" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" />
      </svg>
    </span>
  )
}
