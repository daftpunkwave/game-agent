/** Legacy acknowledgement compatibility; the current browser has no startup preview gate. */
import type {} from '@game-agent/settings'

import type { Volatile, Context } from '@game-agent/kernel'

import z from '@game-agent/schema'

/** Runtime preferences projected to the browser. */
export interface Config {
  /** Retained for older Clients; no current browser component reads or writes this field. */
  welcomeNoticeVersion: Volatile<string | undefined>
}

/** Compatibility schema for older Clients' persisted acknowledgement. */
export const Config = z.object({
  welcomeNoticeVersion: z.string().volatile(),
})

/** The browser consumes the configuration form projection.
 * @param ctx Plugin context used for optional settings presentation.
 */
export function apply(ctx: Context): void {
  ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })
}
