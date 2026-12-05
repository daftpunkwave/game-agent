/**
 * Responsibilities: Load the Host preset roster for the picker and settings page.
 * Contracts: A refreshed settings revision reloads the roster and stale responses are ignored.
 * Constraints: Loading and retry are local to the mounted consumer.
 */
import { useEffect, useState } from 'react'
import type { AgentPresetRow } from '@game-agent/agent-preset-registry/types'

type Roster = { status: 'loading' | 'error' } | { status: 'ready'; presets: readonly AgentPresetRow[] }

/** Read and refresh the preset roster for the current configuration revision. */
export function usePresetRoster(list: () => Promise<readonly AgentPresetRow[]>, revision: number | undefined) {
  const [roster, setRoster] = useState<Roster>({ status: 'loading' })
  const [retryCount, setRetryCount] = useState(0)
  useEffect(() => {
    let current = true
    setRoster({ status: 'loading' })
    void list().then(presets => {
      if (current) setRoster({ status: 'ready', presets })
    }, () => {
      if (current) setRoster({ status: 'error' })
    })
    return () => { current = false }
  }, [list, revision, retryCount])

  const retry = (): void => {
    setRoster({ status: 'loading' })
    setRetryCount(value => value + 1)
  }
  return { roster, retry }
}
