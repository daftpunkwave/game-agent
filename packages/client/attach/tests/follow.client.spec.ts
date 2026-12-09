/**
 * Responsibilities: Verify passive follow reopening, ordered backfill, and bounded-gap reporting.
 * Contracts: A second snapshot backfills each available event once; a configured bound reports the skipped prefix.
 * Constraints: Client component tests with a deterministic fake Remote; no Host process or network.
 */
import type { Context } from '@game-agent/kernel'
import type { SessionId } from '@game-agent/session/types'
import { describe, expect, it, vi } from 'vitest'
import { followSession } from '../src/follow.ts'

function wireEvent(seq: number): { readonly seq: number; readonly time: number; readonly type: string; readonly data: object } {
  return { seq, time: 1_700_000_000_000 + seq, type: 'user/message', data: { content: [] } }
}

function snapshot(cursor: number, seqs: readonly number[]): object {
  return {
    type: 'snapshot',
    header: { id: 'session-follow' },
    cursor,
    records: seqs.map(seq => ({ event: wireEvent(seq) })),
  }
}

function fakeContext(second: object, page: readonly number[]) {
  let generation = 0
  const eventCalls: { readonly beforeSeq: number; readonly throughSeq: number }[] = []
  const session = {
    follow: (_request: unknown, signal: AbortSignal) => {
      generation += 1
      const current = generation
      return (async function* () {
        if (current === 1) {
          yield snapshot(2, [1, 2])
          throw new Error('fixture carrier dropped')
        }
        yield second
        await new Promise<void>(resolve => {
          if (signal.aborted) resolve()
          else signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
      })()
    },
    events: async (request: { readonly beforeSeq: number; readonly throughSeq: number }) => {
      eventCalls.push(request)
      return {
        ok: true,
        value: { records: page.map(seq => ({ event: wireEvent(seq) })), hasMore: false },
      }
    },
  }
  return {
    ctx: { remote: { session } } as unknown as Context,
    eventCalls,
    generations: () => generation,
  }
}

async function followThroughReconnect(secondSeq: number, page: readonly number[], maxBackfillEvents?: number) {
  const fake = fakeContext(snapshot(secondSeq, [secondSeq]), page)
  const delivered: number[] = []
  const attached: boolean[] = []
  const gaps: [number, number][] = []
  let interrupted = 0
  const handle = followSession(fake.ctx, 'session-follow' as SessionId, {
    onEvent: event => { delivered.push(event.seq) },
    onAttached: info => { attached.push(info.first) },
    onGap: (afterSeq, beforeSeq) => { gaps.push([afterSeq, beforeSeq]) },
    onInterrupted: () => { interrupted += 1 },
  }, { supervised: false, ...(maxBackfillEvents === undefined ? {} : { maxBackfillEvents }) })
  const expected = secondSeq === 5 ? [1, 2, 3, 4, 5] : [1, 2, 4, 5, 6]
  await vi.waitFor(() => { expect(delivered).toEqual(expected) })
  await handle.stop()
  await handle.done
  return { delivered, attached, gaps, interrupted, eventCalls: fake.eventCalls, generations: fake.generations() }
}

describe('attach follow recovery', () => {
  it('reopens a passive follow and backfills missed events once in sequence order', async () => {
    const result = await followThroughReconnect(5, [3, 4])
    expect(result).toMatchObject({
      delivered: [1, 2, 3, 4, 5],
      attached: [true, false],
      gaps: [],
      interrupted: 1,
      generations: 2,
      eventCalls: [{ beforeSeq: 5, throughSeq: 5 }],
    })
  })

  it('reports a gap when the configured backfill limit cannot cover the missed prefix', async () => {
    const result = await followThroughReconnect(6, [3, 4, 5], 2)
    expect(result).toMatchObject({
      delivered: [1, 2, 4, 5, 6],
      attached: [true, false],
      gaps: [[2, 4]],
      interrupted: 1,
      generations: 2,
    })
  })

  it('rejects a zero or unsafe backfill bound before opening a stream', () => {
    const fake = fakeContext(snapshot(3, [3]), [1, 2])
    expect(() => followSession(fake.ctx, 'session-follow' as SessionId, {
      onEvent: () => undefined,
      onAttached: () => undefined,
      onGap: () => undefined,
      onInterrupted: () => undefined,
    }, { supervised: false, maxBackfillEvents: 0 })).toThrow('maxBackfillEvents must be a positive safe integer')
    expect(fake.generations()).toBe(0)
  })
})
