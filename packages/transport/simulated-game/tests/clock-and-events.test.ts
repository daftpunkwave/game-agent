/**
 * Responsibilities: Verify the game clock (rate, pause, step, base-time conversion) and the cursor-addressed event log (paging, re-reads, retention gaps, foreign cursors).
 * Contracts: Time comes from a ManualClock; no timers.
 * Constraints: Deterministic.
 */
import { describe, expect, it } from 'vitest'
import { ManualClock } from '@game-agent/ports'
import { EventLog, GameClock, MAX_GAME_CLOCK_RATE } from '../src/index.ts'

describe('GameClock', () => {
  it('runs at a rate, pauses, steps, and converts game times back to the base clock', () => {
    const base = new ManualClock(1_000)
    const clock = new GameClock(base, { rate: 10 })
    base.advance(100)
    expect(clock.now()).toBe(2_000)
    expect(clock.toBaseTime(3_000)).toBe(1_200)

    clock.pause()
    base.advance(500)
    expect(clock.now()).toBe(2_000)
    expect(clock.toBaseTime(3_000)).toBeUndefined()
    clock.step(250)
    expect(clock.status()).toEqual({ gameTime: 2_250, baseTime: 1_600, rate: 10, paused: true })

    clock.resume()
    clock.setRate(2)
    base.advance(100)
    expect(clock.now()).toBe(2_450)
    expect(clock.toPastBaseTime(2_250)).toBe(1_600)
    expect(clock.toPastBaseTime(9_999_999)).toBe(1_700)
  })

  it('rejects rates and steps outside the accepted range', () => {
    const clock = new GameClock(new ManualClock(0))
    expect(() => clock.setRate(0)).toThrow(/rate/)
    expect(() => clock.setRate(MAX_GAME_CLOCK_RATE + 1)).toThrow(/rate/)
    expect(() => clock.setRate(Number.NaN)).toThrow(/rate/)
    expect(() => clock.step(-1)).toThrow(/step/)
    expect(clock.status().rate).toBe(1)
  })
})

describe('EventLog', () => {
  const event = (id: number) => ({ eventId: `e${id}`, type: 'tick', occurredAt: id, fields: {} })

  it('pages after a cursor and returns the same page for the same cursor', () => {
    const log = new EventLog(100)
    for (let id = 1; id <= 5; id += 1) log.append(event(id))
    const first = log.read(null, 2)
    expect(first).toEqual({ events: [event(1), event(2)], cursor: 2, hasMore: true, gap: false })
    expect(log.read(null, 2)).toEqual(first)
    expect(log.read(2, 10)).toEqual({ events: [event(3), event(4), event(5)], cursor: 5, hasMore: false, gap: false })
    expect(log.read(5, 10)).toEqual({ events: [], cursor: 5, hasMore: false, gap: false })
  })

  it('reports a gap when retention dropped unread events or the cursor belongs to another log', () => {
    const log = new EventLog(8)
    for (let id = 1; id <= 20; id += 1) log.append(event(id))
    const stale = log.read(3, 100)
    expect(stale.gap).toBe(true)
    expect(stale.events[0]?.eventId).toBe('e13')
    expect(stale.events.at(-1)?.eventId).toBe('e20')
    expect(log.read(12, 100).gap).toBe(false)
    const foreign = log.read(500, 100)
    expect(foreign.gap).toBe(true)
    expect(foreign.events).toHaveLength(8)
    expect(new EventLog(4).read(7, 10)).toEqual({ events: [], cursor: 0, hasMore: false, gap: true })
  })
})
