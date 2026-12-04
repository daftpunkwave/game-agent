/** Registers the Web start pages and their matching global sidebar entries. */
import type { Context } from '@game-agent/kernel'
import type {} from '@game-agent/client-ui-layout/client'
import {
  Button, IconBranchOutlineRegular, IconLinkOutlineRegular, IconUploadOutlineRegular, IconUsersOutlineRegular,
} from '@game-agent/client-ui-primitives'
import type {} from '@game-agent/client-ui-sidebar/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@game-agent/client-ui-slots'
import { NS } from './locales.ts'
import css from './StartPages.module.css'

const START_PAGES = [
  { id: 'npc-management', label: 'hero.navigation.npcs', Icon: IconUsersOutlineRegular },
  { id: 'game-integration', label: 'hero.navigation.game', Icon: IconLinkOutlineRegular },
  { id: 'behavior-tree', label: 'hero.navigation.tree', Icon: IconBranchOutlineRegular },
  { id: 'deployment', label: 'hero.navigation.deploy', Icon: IconUploadOutlineRegular },
] as const

// The automation panel uses order 10 in the shared sidebar list.
const START_PAGE_ORDER = 20

interface StartPageInjected {
  readonly titleKey: typeof START_PAGES[number]['label']
  back: () => void
}

function StartPage({ titleKey, back, t }: PropsRuntime<'main'> & InjectFace<StartPageInjected> & PropsLocale<'conversation'>) {
  return (
    <div className={css.page}>
      <h1 className={css.title}>{t(titleKey)}</h1>
      <Button variant="outline" size="sm" className={css.back} onClick={back}>{t('hero.navigation.back')}</Button>
    </div>
  )
}

/** Install the main routes and publish launchers only for available routes. */
export function registerStartPages(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('main', function* () {
    for (const page of START_PAGES) {
      yield ctx.slots.register({
        name: 'main',
        key: page.id,
        locale: NS,
        inject: (): StartPageInjected => ({
          titleKey: page.label,
          back: () => { ctx.layout.selectPanel(null) },
        }),
      }, StartPage)
    }
    yield ctx.slots.inject('sidebar.panellist', function* () {
      const entries = new Map<string, () => void>()
      const sync = (): void => {
        const visible = new Set(ctx.slots.entriesOfSlot('main').map(entry => entry.options.key))
        for (const [index, { id, label, Icon }] of START_PAGES.entries()) {
          const remove = entries.get(id)
          if (!visible.has(id)) {
            entries.delete(id)
            remove?.()
          } else if (remove === undefined) {
            entries.set(id, ctx.slots.register({
              name: 'sidebar.panellist',
              id,
              order: START_PAGE_ORDER + index,
              locale: NS,
              label: () => t(label),
            }, ({ size }) => <Icon size={size} />))
          }
        }
      }
      yield () => { for (const remove of entries.values()) remove() }
      yield ctx.slots.subscribe('main', sync)
      sync()
    })
  })
}
