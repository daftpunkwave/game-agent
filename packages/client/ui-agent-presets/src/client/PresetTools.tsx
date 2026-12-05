/**
 * Responsibilities: Inspect a preset's scoped tool roster on explicit disclosure.
 * Contracts: Each opening reads the Host; failed or superseded reads publish no tool names.
 * Constraints: Inspection neither starts an NPC nor executes a tool.
 */
import { useEffect, useId, useState } from 'react'
import { Button, IconChevronRightOutlineRegular, IconSearchOutlineRegular, Input } from '@game-agent/client-ui-primitives'
import type { AgentPresetSettingsKey } from './locales.ts'
import css from './AgentPresetsSection.module.css'

interface Props {
  readonly preset: string
  readonly name: string
  readonly load: (preset: string) => Promise<readonly string[]>
  readonly t: (key: AgentPresetSettingsKey) => string
}

type ToolState = { status: 'loading' | 'error' } | { status: 'ready'; tools: readonly string[] }

/** Show registered capabilities after the preset's scoped restrictions, with local filtering and retry. */
export function PresetTools({ preset, name, load, t }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<ToolState>({ status: 'loading' })
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!open) return
    let active = true
    void load(preset).then(
      tools => { if (active) setState({ status: 'ready', tools }) },
      () => { if (active) setState({ status: 'error' }) },
    )
    return () => { active = false }
  }, [open, preset, load, attempt])

  const visible = state.status === 'ready'
    ? state.tools.filter(tool => tool.toLowerCase().includes(query.trim().toLowerCase()))
    : []
  return (
    <div className={css.toolDisclosure}>
      <button type="button" className={css.toolToggle} aria-expanded={open} aria-controls={open ? id : undefined}
        aria-label={name + ' · ' + t('viewTools')} onClick={() => {
          if (!open) { setState({ status: 'loading' }); setQuery('') }
          setOpen(value => !value)
        }}>
        <span>{state.status === 'ready' ? t('toolsCount').replace('{count}', String(state.tools.length)) : t('viewTools')}</span>
        <IconChevronRightOutlineRegular size={14} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className={css.toolContent}>
          {state.status === 'loading' && <p role="status" className={css.hint}>{t('toolsLoading')}</p>}
          {state.status === 'error' && (
            <div className={css.status}>
              <p role="alert" className={css.error}>{t('toolsFailed')}</p>
              <Button size="sm" variant="outline" onClick={() => {
                setState({ status: 'loading' }); setAttempt(value => value + 1)
              }}>{t('retry')}</Button>
            </div>
          )}
          {state.status === 'ready' && (
            <>
              {state.tools.length > 0 && (
                <Input type="search" icon={<IconSearchOutlineRegular size={14} />} aria-label={t('filterTools')}
                  placeholder={t('filterTools')} value={query} onChange={event => { setQuery(event.target.value) }} />
              )}
              {visible.length > 0 ? (
                <ul className={css.toolList} aria-label={name + ' · ' + t('viewTools')}>
                  {visible.map(tool => <li key={tool}><code>{tool}</code></li>)}
                </ul>
              ) : <p role="status" className={css.hint}>{t(state.tools.length === 0 ? 'noTools' : 'noToolMatches')}</p>}
              <p className={css.hint}>{t('toolsHint')}</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
