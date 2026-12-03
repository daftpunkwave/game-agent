/** Type fragments retain matching rows with enough hierarchy to inspect their context. */

import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { expect, it, vi } from 'vitest'
import { InspectorTableHierarchy, type InspectorRow } from '../src/client/views/table-model.ts'
import { InspectorTypeFilter } from '../src/client/views/type-filter.ts'

const rows: readonly InspectorRow[] = [
  { key: 'assistant', depth: 0 },
  { key: 'block', parent: 'assistant', depth: 1, disclosure: 'closed' },
  { key: 'delta-1', parent: 'block', depth: 2 },
  { key: 'delta-2', parent: 'block', depth: 2 },
  { key: 'end', parent: 'block', depth: 2 },
  { key: 'tool', depth: 0 },
]
const types = new Map([
  ['assistant', 'assistant/message'], ['block', 'block-start'],
  ['delta-1', 'reasoning-delta'], ['delta-2', 'reasoning-delta'],
  ['end', 'block-end'], ['tool', 'tool/call'],
])
const typeOf = (key: string): string | undefined => types.get(key)

it('matches case-insensitive fragments with optional surrounding stars', () => {
  const filter = new InspectorTypeFilter('  *DeLtA*  ')
  expect(filter.query).toBe('DeLtA')
  expect(filter.active).toBe(true)
  expect(filter.matches('reasoning-delta')).toBe(true)
  expect(filter.matches('tool-call-delta')).toBe(true)
  expect(filter.matches('block-start')).toBe(false)
  expect(filter.matches(undefined)).toBe(false)
  expect(new InspectorTypeFilter('tool/').matches('tool/call')).toBe(true)
})

it.each([
  [' \t**DeLtA***\n ', 'DeLtA'],
  [' ** delta ** ', 'delta'],
  [' **a*b** ', 'a*b'],
  [' * * * ', '*'],
  [' ** \t***\n ** ', '***'],
  ['**\nreasoning-delta\n**', 'reasoning-delta'],
  ['a**b', 'a**b'],
  ['*a\n*b*', 'a\n*b'],
  ['\u00a0***\u2003*\u00a0', ''],
  ['\ufeff**\u00c9e\u0301\ud83d\ude00***\u3000', '\u00c9e\u0301\ud83d\ude00'],
])('removes only the outer star runs before the final trim for %j', (query, expected) => {
  expect(new InspectorTypeFilter(query).query).toBe(expected)
})

it('preserves a long literal star fragment within a bounded real-process deadline', async () => {
  const source = new URL('../src/client/views/type-filter.ts', import.meta.url).href
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '--eval', `
    import { InspectorTypeFilter } from ${JSON.stringify(source)};
    const fragment = 'DeLtA' + '*'.repeat(250_000) + 'tail';
    const filter = new InspectorTypeFilter(' ** ' + fragment + ' ** ');
    process.stdout.write(JSON.stringify({
      queryLength: filter.query.length, preserved: filter.query === fragment, active: filter.active,
      matches: filter.matches('prefix/' + fragment.toLowerCase() + '/suffix'),
      unrelated: filter.matches('reasoning-delta'),
    }));
  `], { encoding: 'utf8', timeout: 5_000, windowsHide: true })
  expect(JSON.parse(stdout)).toEqual({ queryLength: 250_009, preserved: true, active: true, matches: true, unrelated: false })
}, 15_000)

it.each(['', '   ', '***', ' * * '])('leaves the original hierarchy untouched for %j', (query) => {
  const filter = new InspectorTypeFilter(query)
  const reader = vi.fn(typeOf)
  const result = filter.apply(rows, reader)
  expect(filter.active).toBe(false)
  expect(result.rows).toBe(rows)
  expect(result.matches).toEqual(new Set(rows.map(row => row.key)))
  expect(reader).not.toHaveBeenCalled()
})

it('reveals matching descendants of closed blocks without including unrelated children', () => {
  const result = new InspectorTypeFilter('delta').apply(rows, typeOf)
  expect([...result.matches]).toEqual(['delta-1', 'delta-2'])
  expect(result.rows).toEqual([
    { key: 'assistant', depth: 0, disclosure: 'open' },
    { key: 'block', parent: 'assistant', depth: 1, disclosure: 'open' },
    rows[2], rows[3],
  ])
  const hierarchy = new InspectorTableHierarchy(result.rows, new Map())
  expect(hierarchy.rows).toEqual(result.rows)
  expect(hierarchy.stickyIndexes(3)).toEqual([0, 1])
  expect(rows[1]?.disclosure).toBe('closed')
  expect(new InspectorTableHierarchy(result.rows, new Map([
    ['block', { state: 'open', collapsed: true }],
  ])).rows.map(row => row.key)).toEqual(['assistant', 'block'])
})

it('removes empty disclosures and produces an empty result when no type matches', () => {
  const result = new InspectorTypeFilter('block-start').apply(rows, typeOf)
  expect(result.rows).toEqual([
    { key: 'assistant', depth: 0, disclosure: 'open' },
    { key: 'block', parent: 'assistant', depth: 1 },
  ])
  expect(new InspectorTypeFilter('absent').apply(rows, typeOf)).toEqual({ rows: [], matches: new Set() })
})

it('suggests strings in locale-independent UTF-16 code-unit order regardless of row order', async () => {
  const candidates = ['\ue000', 'alpha', 'a\u0301', 'Zeta', '\u00e1', 'Alpha', 'a', 'A', '\ud83d\ude00', 'alpha']
  const byKey = new Map(candidates.map((type, index) => [String(index), type]))
  const candidateRows = [...byKey.keys()].map(key => ({ key, depth: 0 }))
  const expected = ['A', 'Alpha', 'Zeta', 'a', 'alpha', 'a\u0301', '\u00e1', '\ud83d\ude00', '\ue000']
  for (const order of [candidateRows, [...candidateRows].reverse()]) {
    expect(await new InspectorTypeFilter('').suggest(order, key => byKey.get(key))).toEqual(expected)
  }
  expect(candidateRows.map(row => byKey.get(row.key))).toEqual(candidates)
})

it('asynchronously suggests distinct loaded types independently of row disclosure', async () => {
  const reader = vi.fn(typeOf)
  const suggestions = new InspectorTypeFilter('*DELTA*').suggest(rows, reader)
  expect(reader).not.toHaveBeenCalled()
  expect(await suggestions).toEqual(['reasoning-delta'])
  expect(await new InspectorTypeFilter('').suggest([...rows, { key: 'missing', depth: 0 }], reader))
    .toEqual(['assistant/message', 'block-end', 'block-start', 'reasoning-delta', 'tool/call'])
})
