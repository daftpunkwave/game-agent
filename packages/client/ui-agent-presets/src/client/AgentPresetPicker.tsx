/**
 * Responsibilities: Present the Host presets next to the NPC runtime environment.
 * Contracts: The creation surface supplies the recorded preset and applies a new choice.
 * Constraints: Unavailable presets are never submitted and a rejected choice leaves the recorded preset visible.
 */
import { useState } from 'react'
import { presetDisplayText } from '@game-agent/agent-preset-registry/display'
import type { HeroAgentPresetOwnerProps } from '@game-agent/client-ui-conversation/client'
import { Button, IconChevronDownOutlineRegular } from '@game-agent/client-ui-primitives'
import type { InjectFace } from '@game-agent/client-ui-slots'
import type { AgentPresetsInjected } from './AgentPresetsSection.tsx'
import { usePresetRoster } from './preset-roster.ts'
import css from './AgentPresetsSection.module.css'

/** Data shared with the settings page. */
export type AgentPresetPickerInjected = Pick<AgentPresetsInjected, 'hooks' | 'list' | 't'>

/** Render the preset selector for an NPC draft. */
export function AgentPresetPicker({
  presetId, pendingPreset, onSelect, usePresetSettings, list, t,
}: HeroAgentPresetOwnerProps & InjectFace<AgentPresetPickerInjected>) {
  const revision = usePresetSettings(settings => settings.revision)
  const { roster, retry } = usePresetRoster(list, revision)
  const [selectionFailed, setSelectionFailed] = useState(false)
  if (roster.status === 'error') {
    return <Button size="sm" variant="outline" onClick={retry}>{t('pickerReload')}</Button>
  }

  const presets = roster.status === 'ready' ? roster.presets : []
  const available = presets.some(preset => preset.broken === undefined)
  const selected = pendingPreset ?? presetId ?? ''
  const selectedMissing = selected !== '' && !presets.some(preset => preset.id === selected)
  const placeholder = roster.status === 'loading' ? t('loading') : available ? t('pickerChoose') : t('pickerEmpty')

  return (
    <div className={css.presetPicker}>
      <label className={css.presetControl}>
        <span className={css.presetLabel}>{t('pickerLabel')}</span>
        <select
          className={css.presetSelect}
          aria-label={t('pickerLabel')}
          aria-busy={pendingPreset !== undefined || roster.status === 'loading'}
          value={selected}
          disabled={onSelect === undefined || pendingPreset !== undefined || !available}
          onChange={event => {
            const id = event.currentTarget.value
            if (onSelect === undefined || !presets.some(preset => preset.id === id && preset.broken === undefined)) return
            setSelectionFailed(false)
            void onSelect(id).catch(() => { setSelectionFailed(true) })
          }}
        >
          <option value="" disabled>{placeholder}</option>
          {selectedMissing && <option value={selected} disabled>{selected}</option>}
          {presets.map(preset => (
            <option key={preset.id} value={preset.id} disabled={preset.broken !== undefined}>
              {presetDisplayText(preset, t).name}
              {preset.broken === undefined ? '' : ' · ' + t('unavailable')}
            </option>
          ))}
        </select>
        <IconChevronDownOutlineRegular size={12} className={css.presetChevron} />
      </label>
      {selectionFailed && <span role="alert" className={css.presetFailure}>{t('pickerFailed')}</span>}
    </div>
  )
}
