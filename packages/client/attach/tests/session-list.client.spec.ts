/**
 * Responsibilities: Verify the attach list's visible Session states and `--last` selection rule.
 * Contracts: Text rows disclose migration, Agent availability, blankness, and titles; `--last` skips ineligible rows.
 * Constraints: Pure Client tests over wire-shaped summaries; no Host or network.
 */
import { describe, expect, it } from 'vitest'
import type { SessionSummary } from '@game-agent/api-session-controller/types'
import { lastSessionCandidate, sessionListLine } from '../src/session-list.ts'

function summary(overrides: Partial<SessionSummary> = {}): SessionSummary {
  return {
    sessionId: 'session-1' as SessionSummary['sessionId'],
    updatedAt: 1_700_000_000_000,
    running: false,
    blank: false,
    agentAvailable: true,
    cwd: 'C:/work',
    ...overrides,
  }
}

describe('attach session list', () => {
  it('shows migration, availability, blankness, and the projected title', () => {
    expect(sessionListLine(summary({
      formatStatus: 'migration-required',
      agentAvailable: false,
      blank: true,
      projections: { kind: 'cached', asOfSeq: 3, values: { title: 'Workshop notes' } },
    }))).toBe('session-1  idle     2023-11-14T22:13:20.000Z  C:/work  [needs migration] [agent unavailable] [blank] [title "Workshop notes"]')
  })

  it('selects the newest current, nonblank Session with an available Agent', () => {
    const selected = lastSessionCandidate([
      summary({ sessionId: 'blank-newest' as SessionSummary['sessionId'], blank: true }),
      summary({ sessionId: 'migration' as SessionSummary['sessionId'], formatStatus: 'migration-required' }),
      summary({ sessionId: 'cold' as SessionSummary['sessionId'], agentAvailable: false }),
      summary({ sessionId: 'usable' as SessionSummary['sessionId'] }),
    ])
    expect(selected?.sessionId).toBe('usable')
  })

  it('returns no `--last` candidate when every listed Session is ineligible', () => {
    expect(lastSessionCandidate([
      summary({ blank: true }),
      summary({ agentAvailable: false }),
      summary({ formatStatus: 'migration-required' }),
    ])).toBeUndefined()
  })
})
