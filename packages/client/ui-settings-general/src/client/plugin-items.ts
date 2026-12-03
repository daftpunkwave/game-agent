/** The `plugins.item` ledger projected as the Plugins section's card list. */
import type { Context as ClientContext } from '@game-agent/kernel'
import type { ObservableSnapshot } from '@game-agent/client-store'
import { resolveSlotLabel } from '@game-agent/client-ui-slots'
// Type-only: pulls ctx.locale into this program.
import type {} from '@game-agent/client-locale/client'
// Type-only: the `plugins.item` SlotMap entry.
import type {} from '@game-agent/client-ui-settings/client'
import type { PluginItem } from './PluginsSection.tsx'

/**
 * Project the registered `plugins.item` entries in card order. The snapshot
 * is cached until the slot ledger or the locale moves, because labels may be
 * locale-following thunks.
 * @param ctx - the context whose slot registry and locale the projection follows.
 * @returns the card list source.
 */
export function pluginItemsSource(ctx: ClientContext): ObservableSnapshot<readonly PluginItem[]> {
  let version = -1
  let revision = -1
  let items: readonly PluginItem[] = []
  return {
    getSnapshot: () => {
      const nextVersion = ctx.slots.getVersion('plugins.item')
      const nextRevision = ctx.locale.getSnapshot().revision
      if (nextVersion !== version || nextRevision !== revision) {
        version = nextVersion
        revision = nextRevision
        items = ctx.slots.entries('plugins.item')
          .map(entry => ({
            /* v8 ignore next -- list-slot registration requires id (SlotCore rejects an entry without one) */
            id: entry.options.id ?? '',
            order: entry.options.order ?? 0,
            label: resolveSlotLabel(entry.options.label) ?? '',
          }))
          .sort((left, right) => left.order - right.order)
          .map(({ id, label }) => ({ id, label }))
      }
      return items
    },
    subscribe: (listener) => {
      const offLedger = ctx.slots.subscribe('plugins.item', listener)
      const offLocale = ctx.locale.subscribe(listener)
      return () => {
        offLedger()
        offLocale()
      }
    },
  }
}
