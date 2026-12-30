/**
 * Responsibilities: Exercise agent-specific JSONL replay, evaluation, comparisons and bounded input validation.
 * Contracts: Diagnostics never echo source records. Differences exit 1, invalid usage or unreadable evidence exits 2.
 * Constraints: Temporary local files only. No game server, external models or player data.
 */
import { mkdtemp, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { TraceEvaluation } from '@game-agent/trace'
import { main } from '../src/main.ts'

let directory: string
let file: string
let candidate: string
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'game-agent-trace-'))
  file = join(directory, 'baseline.jsonl')
  candidate = join(directory, 'candidate.jsonl')
})
afterEach(async () => { await rm(directory, { recursive: true, force: true }) })

async function invoke(...args: string[]) {
  const lines: string[] = []
  const values: unknown[] = []
  const code = await main(args, { line: text => lines.push(text), json: value => values.push(value) })
  return { code, lines, values }
}

const intent = {
  at: 2, agentId: 'a', category: 'intent', name: 'intent.accepted', tags: ['private'],
  detail: { action: 'activate', intentId: 'i', state: 'accepted', args: { text: 'private' }, correlationId: 'private' },
}
const decision = {
  at: 1, agentId: 'a', category: 'decision', name: 'decision.proposed', tags: [],
  detail: { durationMs: 4, rationale: 'private', rejected: ['private'] },
}
const lines = (...rows: unknown[]) => rows.map(row => JSON.stringify(row)).join('\r\n')

describe('game-agent trace', () => {
  it('replays only projected fields for one agent in timestamp order in text and JSON', async () => {
    await writeFile(file, lines(intent, { ...decision, agentId: 'other' }, decision))
    const args = ['trace', 'replay', '--file', file, '--agent', 'a']
    const text = await invoke(...args)
    expect(text.code).toBe(0)
    expect(text.lines).toEqual(['1  decision.proposed  durationMs=4', '2  intent.accepted  intentId="i"  action="activate"  state="accepted"'])
    const output = await invoke(...args, '--json')
    expect(output).toEqual({ code: 0, lines: [], values: [[
      { at: 1, agentId: 'a', category: 'decision', name: 'decision.proposed', durationMs: 4 },
      { at: 2, agentId: 'a', category: 'intent', name: 'intent.accepted', intentId: 'i', action: 'activate', state: 'accepted' },
    ]] })
  })

  it('reports the trace produced by the built-in simulation without executing it again', async () => {
    const tree = resolve(import.meta.dirname, '../../../examples/simulated-farm/tree.json')
    const simulated = await invoke('simulate', '--tree', tree, '--hours', '1', '--step-minutes', '5', '--trace', file, '--json')
    expect(simulated.code).toBe(0)
    const args = ['trace', 'report', '--file', file, '--agent', 'sim-agent']
    const report = await invoke(...args, '--json')
    expect(report.code).toBe(0)
    expect(report.values[0]).toMatchObject({ agentId: 'sim-agent', actions: { unmatched: 0, missingDispatch: 0 } })
    expect((report.values[0] as TraceEvaluation).actions.succeeded).toBeGreaterThan(0)
    const text = await invoke(...args)
    expect(text.lines.join('\n')).toContain('Declared costs')
    expect(text.lines.join('\n')).toContain('Fulfillment  unavailable')
  })

  it('compares retained fields including timestamps and ignores private differences', async () => {
    await writeFile(file, lines(decision, intent))
    const args = ['trace', 'diff', '--agent', 'a', '--file', file, '--against', candidate]
    await writeFile(candidate, lines({ ...decision, detail: { durationMs: 4 } }, { ...intent, tags: [] }))
    expect(await invoke(...args, '--json')).toMatchObject({ code: 0, values: [{ match: true, difference: null }] })
    await writeFile(candidate, lines(decision, { ...intent, at: 9 }))
    const diff = await invoke(...args, '--json')
    expect(diff).toMatchObject({ code: 1, values: [{ match: false, difference: { index: 1, expected: { at: 2 }, actual: { at: 9 } } }] })
    expect(JSON.stringify(diff)).not.toContain('private')
    await writeFile(candidate, lines(decision))
    const text = await invoke(...args)
    expect(text.code).toBe(1)
    expect(text.lines.at(-1)).toContain('(end of trace)')
    expect(text.lines.join('\n')).not.toContain('private')
  })

  it('reports intermediate goal progress and uncertain settlements without exposing goal text', async () => {
    const goal = { at: 1, agentId: 'a', category: 'tick', tags: [], detail: { goalId: 'g', completed: 0, title: 'private' } }
    await writeFile(file, lines(
      { ...goal, name: 'goal.started' },
      { ...goal, name: 'goal.progress', detail: { ...goal.detail, completed: 1 } },
      intent,
      { ...goal, at: 3, name: 'goal.uncertain', detail: { ...goal.detail, completed: 1 } },
      { ...intent, at: 3, name: 'intent.reconciled', detail: { intentId: 'i', state: 'in-doubt' } },
    ))
    const args = ['trace', 'report', '--agent', 'a', '--file', file]
    const report = await invoke(...args, '--json')
    expect(report).toMatchObject({ code: 0, values: [{
      actions: { accepted: 1, pending: 0, inDoubt: 1 },
      goals: { failed: 0, open: 0, uncertain: 1, progress: 1, fulfillmentRate: null },
    }] })
    const text = (await invoke(...args)).lines.join('\n')
    expect(text).toContain('1 uncertain')
    expect(text).toContain('Intermediate goal steps completed  1')
    expect(text).not.toContain('private')
  })

  it.each([
    ['{"private":', 'is not valid JSON'],
    [lines({ ...decision, category: '__proto__' }), 'is not a trace record'],
    [lines({ ...decision, detail: [] }), 'is not a trace record'],
    [lines({ ...intent, tags: [7] }), 'is not a trace record'],
    ['private'.repeat(40_000), 'exceeds 256 KiB'],
  ])('rejects bad input without partial results or raw row content (case %#)', async (bad, diagnostic) => {
    await writeFile(file, lines(intent) + '\n\n' + bad)
    const result = await invoke('trace', 'replay', '--agent', 'a', '--file', file, '--json')
    expect(result).toEqual({ code: 2, lines: [`error: --file line 3 ${diagnostic}`], values: [] })
    expect(JSON.stringify(result)).not.toContain('private')
  })

  it('rejects oversized files, missing evidence and ambiguous flags', async () => {
    const args = ['trace', 'report', '--file', file]
    expect((await invoke(...args, '--agent', 'a')).code).toBe(2)
    await writeFile(file, lines(intent))
    expect((await invoke(...args)).code).toBe(2)
    expect((await invoke(...args, '--agent', 'other')).lines[0]).toContain('no records')
    expect((await invoke(...args, '--agent', 'a', '--against', candidate)).code).toBe(2)
    expect((await invoke('trace', 'diff', '--file', file, '--agent', 'a')).lines[0]).toContain('--against is required')
    await truncate(file, 16 * 1024 * 1024 + 1)
    expect((await invoke(...args, '--agent', 'a')).lines[0]).toContain('exceeds 16 MiB')
  })
})
