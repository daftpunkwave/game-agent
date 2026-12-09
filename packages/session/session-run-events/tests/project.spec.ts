/**
 * Responsibilities: Specify the run-event projection over wire-shaped Session events.
 * Contracts: Events are plain JSON as a follow stream delivers them (with `seq` and `time`); the projection matches the
 *   headless `--json` vocabulary, accumulates step usage across attempts, and degrades without throwing on malformed
 *   data.
 * Constraints: Pure unit tests; no kernel, no Session, no network.
 */
import { describe, expect, it } from 'vitest'
import { createRunEventProjector, type RunEventSource } from '../src/index.ts'

let seq = 0
/** One wire event as `session/follow` delivers it. */
function wire(type: string, data: unknown, surfaceOp?: unknown): RunEventSource & { seq: number; time: number } {
  seq += 1
  return { type, seq, time: 1_700_000_000_000 + seq, data, ...surfaceOp === undefined ? {} : { surfaceOp } }
}

function message(content: unknown[], extra: Record<string, unknown> = {}): RunEventSource {
  return wire('assistant/message', { turn: 1, step: 1, stream: [], ...extra, message: { role: 'assistant', content } }, 'append')
}

function usageChunk(usage: unknown): unknown {
  return { type: 'chunk', chunk: { type: 'usage', usage } }
}

describe('run-event projection', () => {
  it('projects turn and step boundaries with the turn-end reason', () => {
    const projector = createRunEventProjector()
    expect([
      wire('turn/start', { turn: 3 }),
      wire('step/start', { turn: 3, step: 1 }),
      wire('step/end', { turn: 3, step: 1 }),
      wire('turn/end', { turn: 3, reason: 'completed' }),
    ].flatMap(event => projector.project(event))).toEqual([
      { type: 'status', phase: 'turn_start', turn: 3 },
      { type: 'status', phase: 'step_start', turn: 3, step: 1 },
      { type: 'status', phase: 'step_end', turn: 3, step: 1 },
      { type: 'status', phase: 'turn_end', turn: 3, reason: 'completed' },
    ])
  })

  it('projects committed reasoning and text blocks in content order and skips other blocks', () => {
    const projector = createRunEventProjector()
    expect(projector.project(message([
      { type: 'reasoning', text: 'think first' },
      { type: 'text', text: 'answer' },
      { type: 'tool_call', id: 'c1', name: 'read', arguments: '{}' },
      { type: 'text', text: 'more' },
    ]))).toEqual([
      { type: 'thinking', text: 'think first' },
      { type: 'text', text: 'answer' },
      { type: 'text', text: 'more' },
    ])
  })

  it('projects nothing for a discarded attempt, a user message, or an unknown event', () => {
    const projector = createRunEventProjector()
    expect(projector.project(wire('assistant/attempt', { turn: 1, step: 1, stream: [] }))).toEqual([])
    expect(projector.project(wire('user/message', { message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } }))).toEqual([])
    expect(projector.project(wire('unknown/event', {}))).toEqual([])
  })

  it('projects approval audit requests and decisions with their stable identity', () => {
    const projector = createRunEventProjector()
    expect(projector.project(wire('approval/asked', {
      id: 'approval-1', toolName: 'write', callId: 'call-1', reason: 'outside workspace', ignored: true,
    }))).toEqual([{
      type: 'approval', id: 'approval-1', state: 'asked', tool: 'write', callId: 'call-1', reason: 'outside workspace',
    }])
    expect(projector.project(wire('approval/decided', { id: 'approval-1', outcome: 'unavailable' }))).toEqual([{
      type: 'approval', id: 'approval-1', state: 'decided', outcome: 'unavailable',
    }])
    expect(projector.project(wire('approval/decided', { id: 'approval-2', outcome: 'allowed-once' }))).toEqual([{
      type: 'approval', id: 'approval-2', state: 'decided', outcome: 'allowed-once',
    }])
  })

  it('skips malformed approval audit payloads without throwing', () => {
    const projector = createRunEventProjector()
    expect(projector.project(wire('approval/asked', { id: '', toolName: 'write' }))).toEqual([])
    expect(projector.project(wire('approval/asked', { id: 'a1', toolName: null }))).toEqual([])
    expect(projector.project(wire('approval/decided', { id: 'a1', outcome: 'unknown' }))).toEqual([])
  })

  it('parses tool arguments as the executor does', () => {
    const projector = createRunEventProjector()
    const call = (args: unknown) => projector.project(wire('tool/call', { callId: 'c', name: 'bash', arguments: args }))[0]
    expect(call('{"command":"ls"}')).toEqual({ type: 'tool_call', callId: 'c', tool: 'bash', input: { command: 'ls' } })
    expect(call('')).toMatchObject({ input: {} })
    expect(call('{not json')).toMatchObject({ input: '{not json' })
    expect(call('{"n":1e400}')).toMatchObject({ input: '{"n":1e400}' })
    expect(call({ already: 'parsed' })).toMatchObject({ input: { already: 'parsed' } })
  })

  it('projects appended tool results and skips a compaction replacement', () => {
    const projector = createRunEventProjector()
    const result = (isError: boolean, surfaceOp: unknown, error?: unknown) => projector.project(wire('tool/result', {
      turn: 1, step: 1,
      message: { role: 'tool', toolCallId: 'c', isError, content: [{ type: 'text', text: 'a' }, { type: 'image' }, { type: 'text', text: 'b' }] },
      ...error === undefined ? {} : { error },
    }, surfaceOp))
    expect(result(false, 'append')).toEqual([{ type: 'tool_result', callId: 'c', status: 'completed', result: 'ab' }])
    expect(result(true, 'append', { code: 'denied' })).toEqual([
      { type: 'tool_result', callId: 'c', status: 'error', result: 'ab', error: { code: 'denied' } },
    ])
    expect(result(false, { op: 'replace', startSeq: 1, endSeq: 2 })).toEqual([])
  })

  it('sums usage across a retried attempt and the committed message', () => {
    const projector = createRunEventProjector()
    projector.project(wire('assistant/attempt', { stream: [usageChunk({ inputTokens: 10, outputTokens: 1, totalTokens: 11, cacheReadTokens: 4 })] }))
    projector.project(message([], { usage: { inputTokens: 20, outputTokens: 2, totalTokens: 22 } }))
    expect(projector.project(wire('step/end', { turn: 1, step: 1 }))).toEqual([{
      type: 'status', phase: 'step_end', turn: 1, step: 1,
      usage: { inputTokens: 30, outputTokens: 3, totalTokens: 33 },
    }])
  })

  it('reads a message usage sample from its stream when the field is absent', () => {
    const projector = createRunEventProjector()
    projector.project(message([], { stream: [usageChunk({ inputTokens: 5, outputTokens: 1 })] }))
    expect(projector.project(wire('step/end', { turn: 1, step: 1 }))).toEqual([
      { type: 'status', phase: 'step_end', turn: 1, step: 1, usage: { inputTokens: 5, outputTokens: 1 } },
    ])
  })

  it('omits the step total when any attempt reports no usage, and starts the next step afresh', () => {
    const projector = createRunEventProjector()
    projector.project(wire('assistant/attempt', { stream: [] }))
    projector.project(message([], { usage: { inputTokens: 1, outputTokens: 1 } }))
    expect(projector.project(wire('step/end', { turn: 1, step: 1 }))[0]).not.toHaveProperty('usage')
    projector.project(message([], { usage: { inputTokens: 2, outputTokens: 2 } }))
    expect(projector.project(wire('step/end', { turn: 1, step: 2 }))[0]).toMatchObject({ usage: { inputTokens: 2, outputTokens: 2 } })
  })

  it('omits partial usage after a replay gap and resumes totals at the next step', () => {
    const projector = createRunEventProjector()
    projector.project(wire('step/start', { turn: 1, step: 1 }))
    projector.project(message([], { usage: { inputTokens: 4, outputTokens: 2 } }))
    projector.markGap?.()
    projector.project(message([], { usage: { inputTokens: 6, outputTokens: 3 } }))
    expect(projector.project(wire('step/end', { turn: 1, step: 1 }))[0]).not.toHaveProperty('usage')

    projector.project(wire('step/start', { turn: 1, step: 2 }))
    projector.project(message([], { usage: { inputTokens: 5, outputTokens: 1 } }))
    expect(projector.project(wire('step/end', { turn: 1, step: 2 }))[0])
      .toMatchObject({ usage: { inputTokens: 5, outputTokens: 1 } })
  })

  it('ignores an invalid usage sample and treats an invalid optional bucket as unreported', () => {
    const projector = createRunEventProjector()
    const stepUsage = (...samples: unknown[]) => {
      for (const usage of samples) projector.project(message([], { usage }))
      return projector.project(wire('step/end', { turn: 1, step: 1 }))[0]
    }
    expect(stepUsage({ inputTokens: -1, outputTokens: 2 })).not.toHaveProperty('usage')
    expect(stepUsage({ inputTokens: 1.5, outputTokens: 2 })).not.toHaveProperty('usage')
    expect(stepUsage({ inputTokens: Number.NaN, outputTokens: 2 })).not.toHaveProperty('usage')
    expect(stepUsage({ inputTokens: 1, outputTokens: '2' })).not.toHaveProperty('usage')
    expect(stepUsage({ inputTokens: 1, outputTokens: 2, totalTokens: 'lots', cacheReadTokens: -3, reasoningTokens: 4, extra: 9 }))
      .toEqual({ type: 'status', phase: 'step_end', turn: 1, step: 1, usage: { inputTokens: 1, outputTokens: 2, reasoningTokens: 4 } })
    // An invalid bucket in one attempt drops that bucket from the step total instead of corrupting it.
    expect(stepUsage({ inputTokens: 1, outputTokens: 1, totalTokens: 2 }, { inputTokens: 2, outputTokens: 2, totalTokens: 'x' }))
      .toMatchObject({ usage: { inputTokens: 3, outputTokens: 3 } })
    expect(stepUsage({ inputTokens: 1, outputTokens: 1, totalTokens: 2 }, { inputTokens: 2, outputTokens: 2, totalTokens: 'x' })).not.toHaveProperty('usage.totalTokens')
  })

  it('keeps step usage separate between projector instances', () => {
    const first = createRunEventProjector()
    const second = createRunEventProjector()
    first.project(message([], { usage: { inputTokens: 7, outputTokens: 7 } }))
    expect(second.project(wire('step/end', { turn: 1, step: 1 }))[0]).not.toHaveProperty('usage')
    expect(first.project(wire('step/end', { turn: 1, step: 1 }))[0]).toMatchObject({ usage: { inputTokens: 7 } })
  })

  it('degrades on malformed wire data without throwing', () => {
    const projector = createRunEventProjector()
    expect(projector.project(wire('turn/start', null))).toEqual([{ type: 'status', phase: 'turn_start', turn: undefined }])
    expect(projector.project(wire('assistant/message', { message: { content: 'not a list' } }))).toEqual([])
    expect(projector.project(message([null, 7, { type: 'text', text: 42 }, { type: 'text', text: 'kept' }]))).toEqual([
      { type: 'text', text: 'kept' },
    ])
    expect(projector.project(wire('tool/result', { message: null }, 'append'))).toEqual([
      { type: 'tool_result', callId: undefined, status: 'completed', result: '' },
    ])
    projector.project(message([], { usage: { inputTokens: 'many' }, stream: [null, { type: 'chunk' }] }))
    expect(projector.project(wire('step/end', [1, 2]))[0]).toEqual({ type: 'status', phase: 'step_end', turn: undefined, step: undefined })
  })
})
