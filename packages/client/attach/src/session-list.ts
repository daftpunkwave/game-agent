/**
 * Responsibilities: Format attach session-list rows and select the default `--last` candidate.
 * Contracts: `sessionListLine` exposes migration, availability, blankness, and title state; `lastSessionCandidate`
 *   selects the first ordered row with a current format, an available Agent, and nonblank history.
 * Constraints: Selection and formatting are pure; host ordering and JSON output remain with the attach command.
 */
import type { SessionSummary } from '@game-agent/api-session-controller/types'

/** The newest listed Session that `--last` may actively attach to. */
export function lastSessionCandidate(items: readonly SessionSummary[]): SessionSummary | undefined {
  return items.find(item => item.agentAvailable && !item.blank && item.formatStatus !== 'migration-required')
}

/** One readable text row for `attach --list`. */
export function sessionListLine(item: SessionSummary): string {
  const states = [
    ...item.formatStatus === 'migration-required' ? ['needs migration'] : [],
    ...item.agentAvailable ? [] : ['agent unavailable'],
    ...item.blank ? ['blank'] : [],
  ]
  const title = (item.projections?.values as Record<string, unknown> | undefined)?.['title']
  const details = [
    ...states,
    ...typeof title === 'string' && title.trim() !== '' ? [`title ${JSON.stringify(title)}`] : [],
  ]
  return `${item.sessionId}  ${item.running ? 'running' : 'idle   '}  ${new Date(item.updatedAt).toISOString()}  ${item.cwd ?? ''}${details.length === 0 ? '' : `  ${details.map(detail => `[${detail}]`).join(' ')}`}`
}
