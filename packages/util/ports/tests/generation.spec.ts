/**
 * Responsibilities: Verify process generation ordering under wall-clock rollback.
 * Contracts: One generation source returns strictly increasing values per scope.
 * Constraints: Uses an injected clock and no process or filesystem side effects.
 */
import { describe, expect, it } from 'vitest'
import { ProcessGenerationSource } from '../src/index.ts'

describe('ProcessGenerationSource', () => {
  it('keeps generations strictly increasing across wall-clock rollback', () => {
    let wallClock = 10
    const source = new ProcessGenerationSource(() => wallClock)

    const first = source.next('host')
    wallClock = 1
    const second = source.next('host')
    const third = source.next('host')

    expect(second).toBe(first + 1)
    expect(third).toBe(second + 1)
  })

  it('keeps independent scopes monotonic without sharing their counters', () => {
    const source = new ProcessGenerationSource(() => 10)

    expect(source.next('a')).toBe(10_000)
    expect(source.next('b')).toBe(10_000)
    expect(source.next('a')).toBe(10_001)
  })
})
