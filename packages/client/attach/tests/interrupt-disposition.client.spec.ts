/**
 * Responsibilities: Verify the attach CLI's Ctrl+C timing policy.
 * Contracts: First interactive interrupt cancels; a second within two seconds and every noninteractive interrupt detach.
 * Constraints: Pure Client timing tests; no process signals or terminal are required.
 */
import { describe, expect, it } from 'vitest'
import { interruptDisposition } from '../src/interrupt-disposition.ts'

describe('attach interrupt disposition', () => {
  it('cancels on the first interactive interrupt and after the detach window', () => {
    expect(interruptDisposition(true, undefined, 0)).toBe('cancel')
    expect(interruptDisposition(true, 100, 2100)).toBe('cancel')
  })

  it('detaches on a second interactive interrupt within two seconds', () => {
    expect(interruptDisposition(true, 100, 2099)).toBe('detach')
  })

  it('detaches immediately when input is not interactive', () => {
    expect(interruptDisposition(false, undefined, 0)).toBe('detach')
  })
})
