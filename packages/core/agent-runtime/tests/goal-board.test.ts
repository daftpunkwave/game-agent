/**
 * Responsibilities: Exercise goal reservations across admission, settlement and recovery.
 * Contracts: One intent advances one matching step for its owner. A failed restore leaves the board intact.
 * Constraints: Use deterministic game evidence and the real intent ledger.
 */
import { describe, expect, it } from 'vitest'
import type { ActionFeedback } from '@game-agent/contracts'
import { IntentLedger } from '@game-agent/intent-ledger'
import { ManualClock } from '@game-agent/ports'
import { GoalBoard, type GoalDefinition } from '../src/goals.ts'

const members = [{ agentId: 'a', role: 'sender' }, { agentId: 'b', role: 'reviewer' }]
const transfer = { action: 'transfer', args: { amount: 1 } }
const review = { action: 'review', args: {} }
const delivery: GoalDefinition = { id: 'delivery', owner: 'a', title: 'Deliver', horizon: 'short', steps: [transfer] }
const other: GoalDefinition = { ...delivery, id: 'other' }
const approval: GoalDefinition = { ...delivery, id: 'approval', owner: 'b', steps: [review] }
const move = { agentId: 'a', ...transfer }
const command = { ...move, intentId: 'one', source: 'tree' as const, issuedAt: 10, idempotencyKey: 'a:one' }

function feedback(intentId: string, state: ActionFeedback['state'], action = transfer.action): ActionFeedback {
  return { intentId, action, state, source: 'tree', via: 'receipt', at: 10 }
}

function ledger(terminalCapacity = 5) {
  return new IntentLedger({ clock: new ManualClock(10), defaultSettleMs: 100, graceMs: 5, graceRatio: 0, terminalCapacity })
}

describe('goal reservations', () => {
  it('rechecks the original reservation when another matching goal becomes ready during a checkpoint write', () => {
    const board = new GoalBoard(members, [{ ...other, dependsOn: ['approval'] }, delivery, approval])
    expect(board.authorize(move, 'same')).toBe(true)
    expect(board.authorize({ agentId: 'b', ...review }, 'same')).toBe(true)
    board.record('b', feedback('same', 'succeeded', 'review'))
    expect(board.authorize(move, 'same')).toBe(true)
    expect(board.authorize({ ...move, args: { amount: 2 } }, 'same')).toBe(false)
    expect(board.checkpoint('a').map(item => item.progress.pending)).toEqual([undefined, 'same'])
    expect(board.record('a', feedback('same', 'succeeded', 'review'))).toEqual([])
    expect(board.record('a', feedback('same', 'succeeded')).at(-1)).toMatchObject({ goalId: 'delivery', status: 'completed' })
    expect(board.record('a', feedback('same', 'succeeded'))).toEqual([])
    expect(board.authorize(move, 'same')).toBe(false)
    expect(board.authorize(move, 'next')).toBe(true)
  })

  it('releases an unsent reservation but keeps confirmed and uncertain deliveries bound', () => {
    const board = new GoalBoard(members, [delivery])
    board.authorize(move, 'unsent')
    board.record('a', feedback('unsent', 'refused'))
    expect(board.authorize(move, 'sent')).toBe(true)
    board.record('a', feedback('sent', 'accepted'))
    board.record('a', feedback('sent', 'refused'))
    expect(board.authorize(move, 'replacement')).toBe(false)
    board.record('a', feedback('sent', 'in-doubt'))
    expect(board.authorize(move, 'sent')).toBe(false)
    expect(board.record('a', feedback('sent', 'succeeded')).at(-1)?.status).toBe('completed')
  })
})

describe('goal checkpoints', () => {
  it('rejects duplicate claims atomically within one owner and permits the same local id for another owner', () => {
    const board = new GoalBoard(members, [delivery, other, approval])
    const saved = board.checkpoint('a')
    saved[0]!.progress.pending = 'same'
    saved[1]!.progress.pending = 'same'
    expect(() => board.restore('a', saved)).toThrow(/intent/i)
    expect(board.checkpoint('a').map(item => item.progress)).toEqual([{ completed: 0 }, { completed: 0 }])
    saved[1]!.progress = { completed: 0 }
    board.restore('a', saved)
    const peer = board.checkpoint('b')
    peer[0]!.progress.pending = 'same'
    board.restore('b', peer)
    expect(board.record('b', feedback('same', 'succeeded', 'review')).at(-1)?.goalId).toBe('approval')
    expect(board.checkpoint('a')).toEqual(saved)
  })

  it.each([
    { completed: 1 },
    { completed: 1, lastIntent: 'one', outcome: 'failed' },
    { completed: 0, lastIntent: 'one' },
    { completed: 0, outcome: 'failed' },
    { completed: 0, pending: 'two', lastIntent: 'one', outcome: 'uncertain' },
  ] as const)('rejects contradictory progress %j', progress => {
    const board = new GoalBoard(members, [delivery])
    expect(() => board.restore('a', [{ definition: delivery, progress }])).toThrow(/progress/)
  })

  it('preserves live progress on stale recovery and accepts identical evidence', () => {
    const board = new GoalBoard(members, [delivery])
    const empty = board.checkpoint('a')
    board.authorize(move, 'one')
    const pending = board.checkpoint('a')
    expect(() => board.restore('a', empty)).toThrow(/conflict/i)
    board.record('a', feedback('one', 'succeeded'))
    const complete = board.checkpoint('a')
    expect(() => board.restore('a', pending)).toThrow(/conflict/i)
    board.restore('a', complete)
    expect(board.checkpoint('a')).toEqual(complete)
    expect(board.authorize(move, 'two')).toBe(false)
  })

  it('validates local prerequisites while allowing another owner to restore later', () => {
    const board = new GoalBoard(members, [delivery, { ...other, dependsOn: ['delivery', 'approval'] }, approval])
    const saved = board.checkpoint('a')
    saved[1]!.progress = { completed: 0, pending: 'two' }
    expect(() => board.restore('a', saved)).toThrow(/dependency/)
    saved[0]!.progress = { completed: 1, lastIntent: 'one' }
    board.restore('a', saved)
    expect(board.checkpoint('a')).toEqual(saved)
  })

  it('checks the saved reservation against the owning ledger and recovers write-ahead uncertainty', () => {
    const source = new GoalBoard(members, [delivery])
    source.authorize(move, 'one')
    const saved = source.checkpoint('a')
    const board = new GoalBoard(members, [delivery])
    const commands = ledger()
    expect(() => board.restore('a', saved, commands)).toThrow(/evidence/)
    for (const mismatch of [{ agentId: 'b' }, { action: 'review' }, { args: { amount: 2 } }]) {
      const wrong = ledger()
      wrong.record({ ...command, ...mismatch })
      wrong.markSent('one')
      wrong.markInDoubt('one', 'no receipt')
      expect(() => board.restore('a', saved, wrong)).toThrow(/evidence/)
    }
    commands.record(command)
    commands.prepareSend('one')
    const restored = ledger()
    restored.restore(commands.checkpoint(), 'a')
    board.restore('a', saved, restored)
    expect(board.authorize(move, 'two')).toBe(false)
  })

  it('distinguishes a previous successful step from the current reservation before and after a receipt', () => {
    const definitions = [{ ...delivery, steps: [transfer, review] }]
    const board = new GoalBoard(members, definitions)
    const commands = ledger()
    board.authorize(move, 'one')
    commands.record(command)
    commands.markSent('one')
    commands.applyReceipt('one', { kind: 'completed', outcome: {} })
    board.record('a', feedback('one', 'succeeded'))
    board.authorize({ agentId: 'a', ...review }, 'two')
    commands.record({ ...command, ...review, intentId: 'two', idempotencyKey: 'a:two' })
    commands.prepareSend('two')
    const writing = board.checkpoint('a')
    const recovered = ledger()
    recovered.restore(commands.checkpoint(), 'a')
    new GoalBoard(members, definitions).restore('a', writing, recovered)
    commands.markSent('two')
    commands.applyReceipt('two', { kind: 'accepted', correlationId: 'ticket' })
    expect(() => new GoalBoard(members, definitions).restore('a', writing, commands)).toThrow(/evidence/)
    board.record('a', feedback('two', 'accepted', 'review'))
    const restored = new GoalBoard(members, definitions)
    restored.restore('a', board.checkpoint('a'), commands)
    expect(restored.checkpoint('a')[0]?.progress).toEqual({ completed: 1, pending: 'two', lastIntent: 'two' })
  })

  it('rejects completion that contradicts the retained receipt', () => {
    const board = new GoalBoard(members, [delivery])
    const commands = ledger()
    commands.record(command)
    commands.markSent('one')
    commands.applyReceipt('one', { kind: 'rejected', reason: 'closed' })
    const progress = { completed: 1, lastIntent: 'one' }
    expect(() => board.restore('a', [{ definition: delivery, progress }], commands)).toThrow(/evidence/)
    expect(board.authorize(move)).toBe(true)
  })

  it('retains an uncertain goal after the terminal unknown record leaves bounded history', () => {
    const board = new GoalBoard(members, [delivery])
    const commands = ledger(0)
    board.authorize(move, 'one')
    commands.record(command)
    commands.markSent('one')
    commands.applyReceipt('one', { kind: 'accepted', correlationId: 'ticket' })
    commands.markOverdue('one')
    commands.resolveReconciliation('one', { kind: 'unknown' })
    expect(commands.get('one')).toBeUndefined()
    board.record('a', feedback('one', 'unknown'))
    const restored = new GoalBoard(members, [delivery])
    restored.restore('a', board.checkpoint('a'), commands)
    expect(restored.authorize(move, 'two')).toBe(false)
    expect(restored.checkpoint('a')[0]?.progress.outcome).toBe('uncertain')
  })
})
