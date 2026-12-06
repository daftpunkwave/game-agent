/**
 * The Plugins section: one card per `plugins.item` entry, each opening that
 * plugin's own settings page. The section declares `plugins.item` and draws
 * only the list and the page frame; every card's one-liner and every page's
 * form come from the entry that registered it.
 */
import { useId, useState } from 'react'
import type { ObservableSnapshot } from '@game-agent/client-store'
import { Button, IconChevronDownOutlineRegular } from '@game-agent/client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime } from '@game-agent/client-ui-slots'
import css from './PluginsSection.module.css'

/** One `plugins.item` entry as the section lists it. */
export interface PluginItem {
  /** Registration id: the card key and the page the card opens. */
  readonly id: string
  /** Card and page title in the active locale. */
  readonly label: string
}

/** The entries the section lists, in card order. */
export interface PluginsSectionInjected {
  hooks: { items: ObservableSnapshot<readonly PluginItem[]> }
}

/** Full component props: section owner share, item render share, copy, and the entry list. */
export type PluginsSectionComponentProps = PropsRuntime<'settings.section'> & PropsRenderSlots<'plugins.item'>
  & PropsLocale<'settings'> & InjectFace<PluginsSectionInjected>

type RenderItem = PluginsSectionComponentProps['renderSlot']

/**
 * One card: the title is the button that opens the page, stretched over the
 * card, and the entry's one-liner describes it.
 */
function ItemCard({ item, renderSlot, onOpen, openLabel }: {
  readonly item: PluginItem
  readonly renderSlot: RenderItem
  readonly onOpen: () => void
  readonly openLabel: string
}) {
  const descriptionId = useId()
  return (
    <li className={css.card} data-plugin-item={item.id}>
      <button type="button" className={css.cardOpen} aria-label={openLabel} aria-describedby={descriptionId} onClick={onOpen}>
        {item.label}
      </button>
      <div className={css.cardDesc} id={descriptionId}>{renderSlot('plugins.item', { view: 'summary' }, { only: item.id })}</div>
    </li>
  )
}

/**
 * Render the card list, or the page of the card the user opened. A page whose
 * entry unregisters falls back to the list.
 * @param props - composed slot props.
 * @returns the section element tree.
 */
export function PluginsSection({ renderSlot, useItems, t }: PluginsSectionComponentProps) {
  const items = useItems(value => value)
  const [openId, setOpenId] = useState<string | undefined>(undefined)
  const open = items.find(item => item.id === openId)
  if (open !== undefined) {
    return (
      <div className={css.detail} data-plugin-item-detail={open.id}>
        <Button variant="ghost" size="sm" className={css.crumb}
          icon={<IconChevronDownOutlineRegular className={css.crumbIcon} size={12} aria-hidden="true" />}
          onClick={() => { setOpenId(undefined) }}>{t('plugins.back')}</Button>
        <h3 className={css.detailTitle}>{open.label}</h3>
        <div className={css.detailDesc}>{renderSlot('plugins.item', { view: 'summary' }, { only: open.id })}</div>
        <section className={css.detailBody}>
          {renderSlot('plugins.item', { view: 'page' }, { only: open.id })}
        </section>
      </div>
    )
  }
  if (items.length === 0) return <p className={css.empty}>{t('plugins.empty')}</p>
  return (
    <ul className={css.cards}>
      {items.map(item => (
        <ItemCard key={item.id} item={item} renderSlot={renderSlot} openLabel={t('plugins.open', { name: item.label })}
          onOpen={() => { setOpenId(item.id) }} />
      ))}
    </ul>
  )
}
