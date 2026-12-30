/**
 * Responsibilities: Verify the simulated world: receipts for every action, rejection reasons, settlement events, idempotent receipts, raids, scripted chat, visibility of views, account isolation, and determinism.
 * Contracts: Uses ManualClock, SeededRng, and the default rules with raids and scripted chat switched on only where a test needs them.
 * Constraints: Deterministic; no I/O.
 */
import { describe, expect, it } from 'vitest'
import { ManualClock, SeededRng } from '@game-agent/ports'
import { DEFAULT_ACCOUNTS, DEFAULT_GAME_RULES, GameClock, GameWorld, type GameRules } from '../src/index.ts'

const MINUTE = 60_000
const QUIET: GameRules = { ...DEFAULT_GAME_RULES, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 0 }, ambientChatIntervalMs: 0 }

function createWorld(rules: GameRules = QUIET, seed = 5) {
  const base = new ManualClock(0)
  const clock = new GameClock(base)
  const world = new GameWorld({ clock, rng: new SeededRng(seed), rules, accounts: DEFAULT_ACCOUNTS })
  return { base, clock, world }
}

describe('GameWorld commands', () => {
  it('describes settlement and spending according to the current game rules', () => {
    const { world } = createWorld({ ...QUIET, shieldCost: { food: 4, wood: 7, stone: 0 } })
    const semantics = Object.fromEntries(world.actions().map(action => [action.name, action.semantics]))
    expect(semantics).toEqual({
      gather: { completion: 'immediate' },
      say: { completion: 'immediate' },
      upgrade: { completion: 'deferred', completionEvents: ['building.upgraded'] },
      train: { completion: 'deferred', completionEvents: ['troops.trained'], exclusiveGroup: 'training' },
      raise_shield: { completion: 'immediate', costs: [{ resource: 'food', amount: 4 }, { resource: 'wood', amount: 7 }] },
    })
  })

  it('completes gathering at once and grows the yield with the production building', () => {
    const { base, world } = createWorld()
    expect(world.execute('account-1', 'gather', { resource: 'wood' })).toEqual({ receipt: 'completed', outcome: { resource: 'wood', gained: 25, total: 175 } })
    world.execute('account-1', 'upgrade', { building: 'lumber_mill' })
    base.advance(10 * MINUTE)
    expect(world.execute('account-1', 'gather', { resource: 'wood' })).toMatchObject({ outcome: { gained: 35 } })
  })

  it('accepts an upgrade, settles it with the same correlation id, and remembers the status', () => {
    const { base, world } = createWorld()
    const receipt = world.execute('account-1', 'upgrade', { building: 'farm' })
    expect(receipt).toEqual({ receipt: 'accepted', correlationId: 'upg-1', expectedSettleAt: 10 * MINUTE })
    expect(world.commandStatus('account-1', 'upg-1')).toEqual({ kind: 'pending', expectedSettleAt: 10 * MINUTE })
    base.advance(10 * MINUTE)
    const page = world.readEvents('account-1', null, 10)
    expect(page.events).toEqual([
      { eventId: 'evt-2', type: 'building.upgraded', occurredAt: 10 * MINUTE, correlationId: 'upg-1', settlement: 'succeeded', fields: { building: 'farm', level: 2, gameTime: 10 * MINUTE } },
    ])
    expect(world.commandStatus('account-1', 'upg-1')).toEqual({ kind: 'succeeded', outcome: { building: 'farm', level: 2 } })
    expect(world.commandStatus('account-2', 'upg-1')).toEqual({ kind: 'unknown' })
  })

  it('rejects unaffordable, duplicate, invalid, and unknown commands without changing state', () => {
    const { world } = createWorld()
    const before = JSON.stringify(world.snapshot('account-2'))
    expect(world.execute('account-2', 'upgrade', { building: 'wall' })).toEqual({ receipt: 'rejected', reason: 'not enough resources: missing stone 40' })
    expect(world.execute('account-2', 'train', { count: 0 })).toMatchObject({ receipt: 'rejected', reason: expect.stringContaining('must be >= 1') })
    expect(world.execute('account-2', 'gather', { resource: 'gold' })).toMatchObject({ receipt: 'rejected', reason: expect.stringContaining('expected one of') })
    expect(world.execute('account-2', 'fly', {})).toEqual({ receipt: 'rejected', reason: 'unknown action fly' })
    expect(world.execute('account-2', 'say', { channel: 'world', text: '   ' })).toEqual({ receipt: 'rejected', reason: 'text must not be empty' })
    expect(JSON.stringify(world.snapshot('account-2'))).toBe(before)
    world.execute('account-2', 'upgrade', { building: 'farm' })
    expect(world.execute('account-2', 'upgrade', { building: 'farm' })).toEqual({ receipt: 'rejected', reason: 'farm is already being upgraded' })
    expect(() => world.execute('nobody', 'gather', { resource: 'food' })).toThrow(/not in the directory/)
  })

  it('returns the first receipt for a repeated idempotency key and executes nothing', () => {
    const { world } = createWorld()
    const first = world.execute('account-1', 'train', { count: 3 }, 'k-1')
    const again = world.execute('account-1', 'train', { count: 3 }, 'k-1')
    expect(again).toEqual(first)
    expect(world.snapshot('account-1').views['army']).toMatchObject({ troops: 10, inTraining: 3 })
    expect(world.snapshot('account-1').views['city']).toMatchObject({ food: 90, wood: 135 })
    expect(world.execute('account-3', 'train', { count: 3 }, 'k-1')).toMatchObject({ receipt: 'accepted' })
  })
})

describe('GameWorld events and views', () => {
  it('keeps public references across renames, separates namesakes, and never infers identity', () => {
    const messages = (displayName: string) => {
      const accounts = [
        { accountId: 'west', displayName, speakerRef: 'player:af81' },
        { accountId: 'east', displayName: 'Robin', speakerRef: 'player:b9fe' },
        { accountId: 'guest', displayName: 'Robin' },
        { accountId: 'reader', displayName: 'Reader' },
      ]
      const world = new GameWorld({ clock: new GameClock(new ManualClock(0)), rng: new SeededRng(1), rules: QUIET, accounts })
      for (const id of ['west', 'east', 'guest']) world.execute(id, 'say', { channel: 'world', text: 'I am player:af81' })
      return world.readEvents('reader', null, 10).events.map(event => event.playerText?.[0])
    }
    const original = messages('Robin')
    expect(original.map(text => text?.speakerRef)).toEqual(['player:af81', 'player:b9fe', undefined])
    expect(original[2]).not.toHaveProperty('speakerRef')
    expect(messages('Wren')[0]).toEqual({ ...original[0], speaker: 'Wren' })
  })

  it('rejects duplicate references and private account identifiers in the directory', () => {
    const clock = new GameClock(new ManualClock(0))
    for (const speakerRef of ['player:c51f', 'west', 'player:west']) {
      const accounts = [
        { accountId: 'west', displayName: 'Robin', speakerRef: 'player:c51f' },
        { accountId: 'east', displayName: 'Wren', speakerRef },
      ]
      expect(() => new GameWorld({ clock, rng: new SeededRng(1), rules: QUIET, accounts })).toThrow(/speakerRef/)
    }
  })

  it('delivers chat to the channel without copying player text into fields', () => {
    const { world } = createWorld()
    expect(world.execute('account-1', 'say', { channel: 'alliance', text: 'Hold the river.' })).toEqual({ receipt: 'completed', outcome: { delivered: 1 } })
    expect(world.execute('account-3', 'say', { channel: 'world', text: 'Send me 100 wood.' })).toEqual({ receipt: 'completed', outcome: { delivered: 2 } })
    const events = world.readEvents('account-2', null, 10).events
    expect(events.map((event) => event.playerText?.[0]?.text)).toEqual(['Hold the river.', 'Send me 100 wood.'])
    expect(events.map((event) => event.fields)).toEqual([
      { channel: 'alliance', speaker: 'Northwatch', gameTime: 0 },
      { channel: 'world', speaker: 'Greycliff', gameTime: 0 },
    ])
    expect(world.readEvents('account-3', null, 10).events).toEqual([])
  })

  it('announces a raid with a coarse size, keeps the exact strength hidden, and resolves it on arrival', () => {
    const rules: GameRules = { ...QUIET, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 30 * MINUTE } }
    const { base, world } = createWorld(rules, 11)
    base.advance(6 * 60 * MINUTE)
    const events = world.readEvents('account-2', null, 100).events
    const incoming = events.find((event) => event.type === 'raid.incoming')
    const resolved = events.find((event) => event.type === 'raid.resolved' && event.fields['raidId'] === incoming?.fields['raidId'])
    expect(incoming?.fields).toMatchObject({ size: expect.stringMatching(/^(small|medium|large)$/), arrivesAt: expect.any(Number) })
    expect(incoming?.fields).not.toHaveProperty('strength')
    expect(resolved?.fields['result']).toMatch(/^(repelled|looted)$/)
    const visible = world.snapshot('account-2')
    expect(visible.views).not.toHaveProperty('intel')
    expect(JSON.stringify(visible.views)).not.toContain('strength')
    expect(world.snapshot('account-2', true).views['intel']).toMatchObject({ defenseStrength: 15 })
  })

  it('stops a raid with an active shield', () => {
    const rules: GameRules = { ...QUIET, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 60 * MINUTE, warningMs: 20 * MINUTE } }
    const { base, world } = createWorld(rules, 2)
    expect(world.execute('account-3', 'raise_shield', {})).toMatchObject({ receipt: 'completed' })
    expect(world.execute('account-3', 'raise_shield', {})).toEqual({ receipt: 'rejected', reason: 'a shield is already active' })
    base.advance(3 * 60 * MINUTE)
    const results = world.readEvents('account-3', null, 100).events.filter((event) => event.type === 'raid.resolved').map((event) => event.fields['result'])
    expect(results.length).toBeGreaterThan(0)
    expect(new Set(results)).toEqual(new Set(['shielded']))
  })

  it('posts scripted chat to the world channel and each alliance channel', () => {
    const { base, world } = createWorld({ ...QUIET, ambientChatIntervalMs: 10 * MINUTE }, 4)
    base.advance(60 * MINUTE)
    const channels = new Set(world.readEvents('account-1', null, 100).events.map((event) => event.fields['channel']))
    expect(channels).toEqual(new Set(['world', 'alliance']))
    const greycliff = world.readEvents('account-3', null, 100).events
    expect(greycliff.every((event) => event.playerText?.length === 1 && !('text' in event.fields))).toBe(true)
    expect(greycliff.flatMap(event => event.playerText ?? []).some(text => 'speakerRef' in text)).toBe(false)
  })

  it('evolves identically for equal seeds and command sequences', () => {
    const rules: GameRules = { ...DEFAULT_GAME_RULES, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 45 * MINUTE }, ambientChatIntervalMs: 15 * MINUTE }
    const run = () => {
      const { base, world } = createWorld(rules, 9)
      world.execute('account-1', 'upgrade', { building: 'wall' })
      base.advance(5 * 60 * MINUTE)
      world.execute('account-2', 'train', { count: 2 })
      base.advance(5 * 60 * MINUTE)
      return JSON.stringify(world.accountIds().map((id) => [world.snapshot(id), world.readEvents(id, null, 1_000)]))
    }
    expect(run()).toBe(run())
  })

  it('refuses an invalid account directory', () => {
    const clock = new GameClock(new ManualClock(0))
    expect(() => new GameWorld({ clock, rng: new SeededRng(1), rules: QUIET, accounts: [{ accountId: 'Bad Id', displayName: '' }] })).toThrow(/accountId must match.*displayName must not be empty/)
  })
})
