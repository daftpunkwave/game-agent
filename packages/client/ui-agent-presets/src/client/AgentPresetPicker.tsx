/**
 * Responsibilities: Present the Host presets beside the NPC runtime environment through shared selection chrome.
 * Contracts: The creation surface supplies the recorded preset and applies a new choice.
 * Constraints: Unavailable presets are never submitted; pending and rejected choices preserve the recorded selection.
 */
import { useEffect, useRef, useState } from 'react'
import { presetDisplayText } from '@game-agent/agent-preset-registry/display'
import type { HeroAgentPresetOwnerProps } from '@game-agent/client-ui-conversation/client'
import { IconUsersOutlineRegular, Menu, PickerTrigger } from '@game-agent/client-ui-primitives'
import type { InjectFace } from '@game-agent/client-ui-slots'
import type { AgentPresetsInjected } from './AgentPresetsSection.tsx'
import { usePresetRoster } from './preset-roster.ts'
import css from './AgentPresetsSection.module.css'

/** Data shared with the settings page. */
export type AgentPresetPickerInjected = Pick<AgentPresetsInjected, 'hooks' | 'list' | 't'>

/** Render the owner-controlled preset menu for an NPC draft. */
export function AgentPresetPicker({
  presetId, pendingPreset, onSelect, usePresetSettings, list, t,
}: HeroAgentPresetOwnerProps & InjectFace<AgentPresetPickerInjected>) {
  const revision = usePresetSettings(settings => settings.revision)
  const { roster, retry } = usePresetRoster(list, revision)
  const [menuOpen, setMenuOpen] = useState(false)
  const [selectionFailed, setSelectionFailed] = useState(false)
  const anchorRef = useRef<HTMLButtonElement>(null)
  const failed = roster.status === 'error'
  const presets = roster.status === 'ready' ? roster.presets : []
  const available = presets.some(preset => preset.broken === undefined)
  const selected = pendingPreset ?? presetId
  const current = presets.find(preset => preset.id === selected)
  const busy = pendingPreset !== undefined || roster.status === 'loading'
  const disabled = !failed && (onSelect === undefined || busy || !available)
  const placeholder = available ? t('pickerChoose') : t('pickerEmpty')
  const value = failed ? t('pickerReload') : roster.status === 'loading' ? t('loading')
    : current === undefined ? selected ?? placeholder : presetDisplayText(current, t).name

  useEffect(() => {
    if (disabled || failed) setMenuOpen(false)
  }, [disabled, failed])

  return (
    <div className={css.presetPicker}>
      <PickerTrigger ref={anchorRef} label={t('pickerLabel')} value={value}
        icon={<IconUsersOutlineRegular size={20} />} busy={busy} disabled={disabled}
        open={failed ? undefined : menuOpen}
        onClick={failed ? retry : () => { setMenuOpen(open => !open) }} />
      <Menu open={menuOpen && !disabled && !failed} anchor={null} anchorRef={anchorRef} portal
        minWidthFromAnchor autoFocus maxVisibleRows={6}
        selectedId={selected} onClose={() => { setMenuOpen(false) }}
        items={presets.map(preset => ({
          id: preset.id,
          label: presetDisplayText(preset, t).name + (preset.broken === undefined ? '' : ' · ' + t('unavailable')),
          disabled: preset.broken !== undefined,
          icon: <IconUsersOutlineRegular size={16} />,
        }))}
        onSelect={id => {
          if (onSelect === undefined || !presets.some(preset => preset.id === id && preset.broken === undefined)) return
          setMenuOpen(false)
          setSelectionFailed(false)
          void onSelect(id).catch(() => { setSelectionFailed(true) })
        }} />
      {selectionFailed && <span role="alert" className={css.presetFailure}>{t('pickerFailed')}</span>}
    </div>
  )
}
