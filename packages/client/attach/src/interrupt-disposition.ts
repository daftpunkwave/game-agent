/**
 * Responsibilities: Choose whether one attach Ctrl+C cancels the turn or detaches the terminal client.
 * Contracts: Noninteractive input detaches immediately; interactive input cancels once and detaches on a second
 *   interrupt less than two seconds later.
 * Constraints: Pure timing decision so the CLI signal handler can be tested without a terminal or process signal.
 */

/** The action the attach signal handler takes for one Ctrl+C. */
export type InterruptDisposition = 'cancel' | 'detach'

const DETACH_INTERRUPT_WINDOW_MS = 2_000

/**
 * Decide how the CLI handles one interrupt.
 * @param interactive - whether a person is typing into a terminal.
 * @param lastInterruptAt - previous interrupt timestamp, or undefined before the first one.
 * @param now - current timestamp in the same units as `lastInterruptAt`.
 * @returns `cancel` for the first interactive interrupt; otherwise `detach` when within two seconds.
 */
export function interruptDisposition(
  interactive: boolean,
  lastInterruptAt: number | undefined,
  now: number,
): InterruptDisposition {
  if (!interactive || lastInterruptAt !== undefined && now - lastInterruptAt < DETACH_INTERRUPT_WINDOW_MS) return 'detach'
  return 'cancel'
}
