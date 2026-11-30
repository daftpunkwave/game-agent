/**
 * Responsibilities: Verify that `compareCodeUnits` sorts strings by UTF-16 code units, independently of the locale.
 * Contracts: Pure comparisons and sorts; no I/O.
 * Constraints: Exercises only the public kit entry.
 */
import { describe, expect, it } from 'vitest'
import { compareCodeUnits } from '../src/index.ts'

describe('compareCodeUnits', () => {
  it('orders by code unit: uppercase, underscore, then lowercase', () => {
    expect(['beta', 'Zeta', 'alpha', 'Alpha', 'A_b', 'Ab', 'AB'].sort(compareCodeUnits))
      .toEqual(['AB', 'A_b', 'Ab', 'Alpha', 'Zeta', 'alpha', 'beta'])
  })

  it('matches the order of a sort without a comparator', () => {
    const values = ['src/a/b.ts', 'src/a-b.ts', 'src/a.ts', 'src/Zed.ts', '@scope/pkg', 'pkg', 'x-api-key', 'authorization']
    expect([...values].sort(compareCodeUnits)).toEqual([...values].sort())
  })

  it('returns zero only for identical strings', () => {
    expect(compareCodeUnits('same', 'same')).toBe(0)
    expect(compareCodeUnits('a', 'b')).toBe(-1)
    expect(compareCodeUnits('b', 'a')).toBe(1)
    // Canonically equivalent but distinct strings, which localeCompare reports as equal.
    expect(compareCodeUnits('caf\u00E9', 'cafe\u0301')).not.toBe(0)
  })

  it('produces one order whatever the input order', () => {
    const composed = 'caf\u00E9'
    const decomposed = 'cafe\u0301'
    expect([composed, decomposed].sort(compareCodeUnits)).toEqual([decomposed, composed].sort(compareCodeUnits))
  })

  it('ignores locale rules that reorder letters', () => {
    expect(['zebra', 'aardvark', 'apple'].sort(compareCodeUnits)).toEqual(['aardvark', 'apple', 'zebra'])
    expect(['yield', 'index', 'jump'].sort(compareCodeUnits)).toEqual(['index', 'jump', 'yield'])
  })
})
