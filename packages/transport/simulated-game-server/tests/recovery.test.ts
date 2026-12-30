/**
 * Responsibilities: Verify that server resets cannot reuse another world's event or command identities.
 * Contracts: A reconnect to the same service continues the log. A new generation reports a gap and replays retained events.
 * Constraints: Deterministic worlds and manual clocks behind the actual service, with no network.
 */
import { describe, expect, it } from 'vitest'
import { ManualClock, SeededRng } from '@game-agent/ports'
import { DEFAULT_ACCOUNTS, DEFAULT_GAME_RULES, GameClock, GameWorld } from '@game-agent/simulated-game'
import { SimulatedGameService } from '../src/game-service.ts'

const account = 'account-1'

function startWorld() {
  const base = new ManualClock(0)
  const world = new GameWorld({
    accounts: DEFAULT_ACCOUNTS, clock: new GameClock(base), rng: new SeededRng(5),
    rules: { ...DEFAULT_GAME_RULES, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 0 }, ambientChatIntervalMs: 0 },
  })
  const service = new SimulatedGameService(world)
  const upgrade = () => service.execute(account, 'upgrade', { building: 'farm' }, 'same-key')
  const receipt = upgrade()
  if (receipt.receipt !== 'accepted') throw new Error('Expected an accepted upgrade')
  expect(upgrade()).toEqual(receipt)
  base.advance(600_000)
  const page = service.readEvents(account, null, 10)
  expect(page.gap).toBe(false)
  expect(page.events).toHaveLength(1)
  expect(page.events[0]).toMatchObject({ correlationId: receipt.correlationId, settlement: 'succeeded', type: 'building.upgraded' })
  expect(service.commandStatus(account, receipt.correlationId)).toEqual({ kind: 'succeeded', outcome: { building: 'farm', level: 2 } })
  expect(upgrade()).toEqual(receipt)
  return { service, page, receipt }
}

describe('simulated game recovery', () => {
  it('detects a reset even when both logs end at the same numeric position', () => {
    const old = startWorld()
    const current = startWorld()
    expect(current.receipt.correlationId).not.toBe(old.receipt.correlationId)
    expect(current.page.events[0]?.eventId).not.toBe(old.page.events[0]?.eventId)
    expect(current.service.commandStatus(account, old.receipt.correlationId)).toEqual({ kind: 'unknown' })
    expect(current.service.commandStatus(account, 'upg-1')).toEqual({ kind: 'unknown' })
    expect(current.service.commandStatus('account-2', current.receipt.correlationId)).toEqual({ kind: 'unknown' })
    for (const cursor of [old.page.cursor, 1, current.service.readEvents('account-2', null, 1).cursor]) {
      expect(current.service.readEvents(account, cursor, 10)).toEqual({ ...current.page, gap: true })
    }
    expect(current.service.readEvents(account, current.page.cursor, 10)).toEqual({
      events: [], cursor: current.page.cursor, hasMore: false, gap: false,
    })
  })

  it('continues pagination inside the new generation after reporting one gap', () => {
    const old = startWorld()
    const { service, page } = startWorld()
    expect(service.execute('account-2', 'say', { channel: 'world', text: 'Ready' }, 'chat')).toMatchObject({ receipt: 'completed' })
    const replay = service.readEvents(account, old.page.cursor, 1)
    expect(replay).toEqual({ ...page, hasMore: true, gap: true })
    const rest = service.readEvents(account, replay.cursor, 1)
    expect(rest).toMatchObject({ gap: false, hasMore: false, events: [{ type: 'chat.message' }] })
    expect(service.readEvents(account, rest.cursor, 1).events).toEqual([])
  })
})
