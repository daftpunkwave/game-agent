/** Registers the Web start pages and their matching global sidebar entries. */
import type { Context } from '@game-agent/kernel'
import clsx from 'clsx'
import { workspaceDisplayTitle } from '@game-agent/api-workspace-controller/default-workspace'
import type { WorkspaceId } from '@game-agent/workspace/types'
import type {} from '@game-agent/client-ui-workspace/client'
import type {} from '@game-agent/client-ui-layout/client'
import {
  Button, IconBranchOutlineRegular, IconFlatListOutlineRegular, IconFolderCloseRegular, IconLinkOutlineRegular,
  IconUploadOutlineRegular, IconUsersOutlineRegular,
} from '@game-agent/client-ui-primitives'
import type {} from '@game-agent/client-ui-sidebar/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@game-agent/client-ui-slots'
import { NS } from './locales.ts'
import css from './StartPages.module.css'

const OVERVIEW = { id: 'overview', label: 'overview.title', Icon: IconFlatListOutlineRegular } as const
const START_PAGES = [
  { id: 'npc-management', label: 'hero.navigation.npcs', Icon: IconUsersOutlineRegular },
  { id: 'game-integration', label: 'hero.navigation.game', Icon: IconLinkOutlineRegular },
  { id: 'behavior-tree', label: 'hero.navigation.tree', Icon: IconBranchOutlineRegular },
  { id: 'deployment', label: 'hero.navigation.deploy', Icon: IconUploadOutlineRegular },
] as const

const NAVIGATION_ENTRIES = [OVERVIEW, ...START_PAGES]
const START_PAGE_ORDER = -10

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

interface OverviewInjected {
  startNpc: (workspaceId?: WorkspaceId) => void
}

function OverviewPage({
  useWorkspaces, useRemoteAccess, startNpc, t,
}: PropsRuntime<'main'> & InjectFace<OverviewInjected> & PropsLocale<'conversation'>) {
  const workspaces = useWorkspaces(state => state)
  const canCreate = useRemoteAccess('session/create')
  const emptyKey = workspaces.state === 'error' ? 'overview.environmentsFailed'
    : workspaces.phase === 'pending' ? 'overview.environmentsLoading' : 'overview.environmentsEmpty'

  return (
    <section className={clsx(css.page, css.overview)}>
      <div className={css.overviewHeader}>
        <h1 className={css.title}>{t('overview.title')}</h1>
        <Button variant="primary" size="sm" disabled={!canCreate} onClick={() => { startNpc() }}>
          {t('overview.create')}
        </Button>
      </div>
      <section className={css.environments}>
        <h2 className={css.sectionTitle}>{t('overview.environments')}</h2>
        {workspaces.items.length === 0 ? (
          <p className={css.environmentPath}>{t(emptyKey)}</p>
        ) : (
          <ul className={css.environmentList}>
            {workspaces.items.map(workspace => {
              const name = workspaceDisplayTitle(workspace.title, t('workspace.defaultName'))
              return (
                <li key={workspace.workspaceId} className={css.environment}>
                  <IconFolderCloseRegular size={18} className={css.environmentIcon} />
                  <div className={css.environmentDetails}>
                    <strong>{name}</strong>
                    <span className={css.environmentPath} dir="auto">{workspace.path}</span>
                  </div>
                  <Button variant="outline" size="sm" disabled={!canCreate}
                    aria-label={t('overview.createIn', { name })}
                    onClick={() => { startNpc(workspace.workspaceId) }}>
                    {t('overview.create')}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </section>
  )
}

/** Install the main routes and publish launchers only for available routes. */
export function registerStartPages(ctx: Context): void {
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('main', function* () {
    yield ctx.slots.register({
      name: 'main', key: OVERVIEW.id, locale: NS,
      inject: (): OverviewInjected => ({ startNpc: workspaceId => { ctx.uiWorkspace.startSession(workspaceId) } }),
    }, OverviewPage)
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
        for (const [index, { id, label, Icon }] of NAVIGATION_ENTRIES.entries()) {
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
