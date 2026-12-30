/**
 * Responsibilities: Verify the shared action discovery contract and rejection of malformed metadata.
 * Contracts: An omitted optional field stays unspecified, and an invalid present field never silently disappears.
 * Constraints: Uses transport-independent JSON values with no game server or model dependency.
 */
import { describe, expect, it } from 'vitest'
import { MCP_ACTION_META_KEY, parseActionMetadata, type ActionMetadata } from '../src/index.ts'

const field = { view: 'panel', field: 'value' }

describe('action metadata', () => {
  it('retains the declared semantics and takes a detached snapshot', () => {
    const input = {
      consumesResources: true,
      tags: ['task'],
      semantics: {
        preconditions: [
          { ...field, op: 'eq', value: null },
          { ...field, op: 'gte', value: 1.5 },
          { ...field, op: 'lte', value: 4 },
        ],
        costs: [{ resource: 'units', amount: 1.5 }],
        effects: [
          { ...field, op: 'set', value: false },
          { ...field, op: 'delta', value: -1.5 },
        ],
        expectedDurationMs: 0,
        exclusiveGroup: 'slot',
        completion: 'deferred',
        completionEvents: ['task.finished', 'task.failed'],
      },
    } satisfies ActionMetadata
    expect(MCP_ACTION_META_KEY).toBe('game-agent/action')
    const parsed = parseActionMetadata(input)
    expect(parsed).toStrictEqual(input)
    input.semantics.costs[0]!.amount = 20
    input.tags.push('later')
    expect(parsed.semantics.costs).toEqual([{ resource: 'units', amount: 1.5 }])
    expect(parsed.tags).toEqual(['task'])
  })

  it('supplies no inferred constraints or defaults', () => {
    const minimal = { consumesResources: false, semantics: {} }
    expect(parseActionMetadata(minimal)).toStrictEqual(minimal)
    for (const completion of ['either', 'immediate']) {
      const input = { ...minimal, semantics: { completion } }
      expect(parseActionMetadata(input)).toStrictEqual(input)
    }
  })

  it.each([
    [null, '$'],
    [{ semantics: {} }, 'consumesResources'],
    [{ consumesResources: false }, 'semantics'],
    [{ consumesResources: 'false', semantics: {} }, 'consumesResources'],
    [{ consumesResources: true, semantics: {}, extra: true }, '$.extra'],
    [{ consumesResources: true, semantics: {}, tags: [1] }, 'tags[0]'],
    [{ consumesResources: false, semantics: [] }, 'semantics'],
  ] as const)('rejects an invalid envelope at %s', (input, path) => {
    expect(() => parseActionMetadata(input)).toThrow(`Invalid game-agent/action metadata at ${path}:`)
  })

  it.each([
    [{ unexpected: 1 }, 'unexpected'],
    [{ completion: 'success' }, 'completion'],
    [{ completionEvents: ['  '] }, 'completionEvents[0]'],
    [{ expectedDurationMs: -1 }, 'expectedDurationMs'],
    [{ expectedDurationMs: Infinity }, 'expectedDurationMs'],
    [{ exclusiveGroup: '' }, 'exclusiveGroup'],
    [{ costs: {} }, 'costs'],
    [{ costs: [{ resource: 'units', amount: -1 }] }, 'costs[0].amount'],
    [{ costs: [{ resource: 'units', amount: NaN }] }, 'costs[0].amount'],
    [{ costs: [{ resource: 'units', amount: 1, formula: 'x' }] }, 'costs[0].formula'],
    [{ costs: [{ amount: 5 }] }, 'costs[0].resource'],
    [{ preconditions: [{ ...field, op: 'gte', value: '1' }] }, 'preconditions[0].value'],
    [{ preconditions: [{ ...field, op: 'lte', value: null }] }, 'preconditions[0].value'],
    [{ preconditions: [{ ...field, op: 'set', value: true }] }, 'preconditions[0].op'],
    [{ preconditions: [{ ...field, op: 'eq', value: [] }] }, 'preconditions[0].value'],
    [{ effects: [{ ...field, op: 'delta', value: true }] }, 'effects[0].value'],
    [{ effects: [{ ...field, op: 'set', value: NaN }] }, 'effects[0].value'],
    [{ effects: [{ ...field, op: 'set', value: {}, hidden: true }] }, 'effects[0].hidden'],
    [{ effects: [{ ...field, op: 'set', value: 'ready', view: ' ' }] }, 'effects[0].view'],
    [{ effects: [{ ...field, op: 'eq', value: 0 }] }, 'effects[0].op'],
  ] as const)('rejects malformed semantics %j', (semantics, path) => {
    expect(() => parseActionMetadata({ consumesResources: false, semantics })).toThrow(`Invalid game-agent/action metadata at semantics.${path}:`)
  })
})
