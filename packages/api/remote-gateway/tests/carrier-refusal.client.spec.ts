/** HTTP status of a refused mux upgrade, read from the socket error event and carried on the carrier failure. */

import { describe, expect, it } from 'vitest'
import { RemoteStreamCarrierError, isRemoteStreamCarrierFailure, upgradeRefusalStatus } from '../src/client/stream-client.ts'

describe('upgradeRefusalStatus', () => {
  it('reads the status Node ws reports for a refused upgrade', () => {
    expect(upgradeRefusalStatus({ error: new Error('Unexpected server response: 401') })).toBe(401)
    expect(upgradeRefusalStatus({ error: new Error('Unexpected server response: 409') })).toBe(409)
  })

  it('reports no status for events that carry none', () => {
    expect(upgradeRefusalStatus(new Event('error'))).toBeUndefined()
    expect(upgradeRefusalStatus({})).toBeUndefined()
    expect(upgradeRefusalStatus({ error: 'Unexpected server response: 401' })).toBeUndefined()
    expect(upgradeRefusalStatus({ error: new Error('connect ECONNREFUSED 127.0.0.1:1') })).toBeUndefined()
    expect(upgradeRefusalStatus({ error: new Error('Unexpected server response: 4011') })).toBeUndefined()
  })
})

describe('RemoteStreamCarrierError status', () => {
  it('keeps the carrier-loss classification whether or not a status is present', () => {
    const refused = new RemoteStreamCarrierError('upgrade refused', { status: 401 })
    const plain = new RemoteStreamCarrierError('closed')
    expect(refused.status).toBe(401)
    expect(plain.status).toBeUndefined()
    expect(isRemoteStreamCarrierFailure(refused)).toBe(true)
    expect(isRemoteStreamCarrierFailure(plain)).toBe(true)
  })
})
