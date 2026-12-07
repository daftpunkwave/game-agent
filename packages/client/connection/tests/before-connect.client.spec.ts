/** Credential refresh before reconnect attempts: retry on failure, terminal on rejection, interruption, and order. */

import { describe, expect, it, vi } from 'vitest'
import {
  ConnectionController,
  ConnectionRejectedError,
  type ConnectionBeforeConnect,
  type ConnectionState,
} from '../src/client/connection.ts'
import { FakeGenerationSource } from './fake-generation.client.ts'

const FAST = { backoffBaseMs: 10, backoffFactor: 2, backoffMaxMs: 40, generationReadyTimeoutMs: 500 }

function quietWarnings(): () => void {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  return () => { warn.mockRestore() }
}

describe('beforeConnect credential refresh', () => {
  it('pauses an automatic retry when its diagnostic callback takes the network offline', async () => {
    vi.useFakeTimers()
    const source = new FakeGenerationSource()
    const beforeConnect = vi.fn<ConnectionBeforeConnect>(async () => undefined)
    const states: ConnectionState[] = []
    const onDiagnostic = vi.fn(() => {
      if (onDiagnostic.mock.calls.length === 1) controller.setNetworkAvailable(false)
    })
    const controller = new ConnectionController(source.source, {
      onDiagnostic,
      onStateChange: state => states.push(state),
    }, FAST, beforeConnect)
    controller.start()
    try {
      await vi.advanceTimersByTimeAsync(0)
      expect(source.activeCount).toBe(1)
      source.fail(new Error('socket dropped'))
      await vi.advanceTimersByTimeAsync(80)
      expect(onDiagnostic).toHaveBeenCalledOnce()
      expect(beforeConnect).not.toHaveBeenCalled()
      expect(source.activeCount).toBe(0)
      expect(states).toEqual(['connected', 'connecting', 'disconnected'])
      await vi.advanceTimersByTimeAsync(5_000)
      expect(beforeConnect).not.toHaveBeenCalled()
      expect(source.activeCount).toBe(0)

      controller.setNetworkAvailable(true)
      await vi.advanceTimersByTimeAsync(40)
      expect(beforeConnect).toHaveBeenCalledOnce()
      expect(source.activeCount).toBe(1)
      expect(states.at(-1)).toBe('connected')
    } finally {
      controller.stop()
      await vi.advanceTimersByTimeAsync(0)
      vi.useRealTimers()
    }
  })

  it('does not refresh credentials when the retry diagnostic stops the controller', async () => {
    const source = new FakeGenerationSource()
    const beforeConnect = vi.fn<ConnectionBeforeConnect>(async () => undefined)
    let controller: ConnectionController
    const onDiagnostic = vi.fn(() => { controller.stop() })
    controller = new ConnectionController(source.source, { onDiagnostic }, FAST, beforeConnect)
    controller.start()
    try {
      await vi.waitFor(() => { expect(source.activeCount).toBe(1) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(onDiagnostic).toHaveBeenCalledOnce() })
      await vi.waitFor(() => { expect(source.activeCount).toBe(0) })
      expect(beforeConnect).not.toHaveBeenCalled()
    } finally {
      controller.stop()
    }
  })

  it('routes reconnect and refresh failures to the diagnostic sink without writing to the console', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const source = new FakeGenerationSource()
    const refreshError = new Error('host unreachable')
    let controller: ConnectionController
    const onDiagnostic = vi.fn<(message: string, error?: unknown) => void>(() => {
      if (onDiagnostic.mock.calls.length === 2) controller.stop()
    })
    controller = new ConnectionController(source.source, { onDiagnostic }, FAST, async () => {
      throw refreshError
    })
    controller.start()
    try {
      await vi.waitFor(() => { expect(source.activeCount).toBe(1) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(onDiagnostic).toHaveBeenCalledTimes(2) })
      expect(onDiagnostic).toHaveBeenNthCalledWith(1, '[connection] connection lost, retry #1')
      expect(onDiagnostic).toHaveBeenNthCalledWith(2, '[connection] credential refresh failed:', refreshError)
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      controller.stop()
      warnSpy.mockRestore()
    }
  })

  it('is not awaited before the first attempt and runs once before each retry, ahead of the carrier reconnect', async () => {
    const restore = quietWarnings()
    const source = new FakeGenerationSource()
    const order: string[] = []
    let connected = 0
    const beforeConnect = vi.fn<ConnectionBeforeConnect>(async () => { order.push('refresh') })
    const controller = new ConnectionController(source.source, {
      onConnected: () => { connected++; order.push('connected') },
      onReconnectRequested: () => { order.push('carrier') },
    }, FAST, beforeConnect)
    controller.start()
    try {
      await vi.waitFor(() => { expect(connected).toBe(1) })
      expect(beforeConnect).not.toHaveBeenCalled()
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(connected).toBe(2) })
      expect(beforeConnect).toHaveBeenCalledOnce()
      expect(order).toEqual(['connected', 'refresh', 'carrier', 'connected'])
    } finally {
      controller.stop()
      restore()
    }
  })

  it('retries with backoff when the refresh fails for an ordinary reason, without opening an attempt', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const source = new FakeGenerationSource()
    const states: ConnectionState[] = []
    let refreshes = 0
    let carrierAttempts = 0
    const controller = new ConnectionController(source.source, {
      onStateChange: state => states.push(state),
      onReconnectRequested: () => { carrierAttempts++ },
    }, FAST, async () => {
      refreshes++
      if (refreshes <= 2) throw new Error('host unreachable')
    })
    controller.start()
    try {
      await vi.waitFor(() => { expect(states).toEqual(['connected']) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(states).toHaveLength(3) })
      expect(refreshes).toBe(3)
      expect(carrierAttempts).toBe(1)
      expect(states).toEqual(['connected', 'connecting', 'connected'])
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      controller.stop()
      warnSpy.mockRestore()
    }
  })

  it('stops in the terminal rejected state when the refresh raises ConnectionRejectedError', async () => {
    const restore = quietWarnings()
    const source = new FakeGenerationSource()
    const states: ConnectionState[] = []
    let refreshes = 0
    let carrierAttempts = 0
    const controller = new ConnectionController(source.source, {
      onStateChange: state => states.push(state),
      onReconnectRequested: () => { carrierAttempts++ },
    }, FAST, async () => {
      refreshes++
      throw new ConnectionRejectedError('launch token rejected', { status: 401 })
    })
    controller.start()
    try {
      await vi.waitFor(() => { expect(states).toEqual(['connected']) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(states).toEqual(['connected', 'connecting', 'rejected']) })
      expect(source.activeCount).toBe(0)
      controller.reconnect()
      await new Promise(resolve => setTimeout(resolve, 80))
      expect(refreshes).toBe(1)
      expect(carrierAttempts).toBe(0)
      expect(source.activeCount).toBe(0)
      expect(states).toEqual(['connected', 'connecting', 'rejected'])
    } finally {
      controller.stop()
      restore()
    }
  })

  it('carries the HTTP status on ConnectionRejectedError', () => {
    const cause = new Error('upgrade refused')
    const error = new ConnectionRejectedError('launch token rejected', { status: 401, cause })
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('ConnectionRejectedError')
    expect(error.status).toBe(401)
    expect(error.cause).toBe(cause)
    expect(new ConnectionRejectedError('no status').status).toBeUndefined()
  })

  it('aborts a pending refresh on stop() without opening an attempt', async () => {
    const restore = quietWarnings()
    const source = new FakeGenerationSource()
    let connected = 0
    let carrierAttempts = 0
    let refreshSignal: AbortSignal | undefined
    const controller = new ConnectionController(source.source, {
      onConnected: () => { connected++ },
      onReconnectRequested: () => { carrierAttempts++ },
    }, FAST, (signal) => {
      refreshSignal = signal
      return new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    })
    controller.start()
    try {
      await vi.waitFor(() => { expect(connected).toBe(1) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(refreshSignal).toBeDefined() })
      controller.stop()
      expect(refreshSignal?.aborted).toBe(true)
      await new Promise(resolve => setTimeout(resolve, 40))
      expect(carrierAttempts).toBe(0)
      expect(source.activeCount).toBe(0)
    } finally {
      controller.stop()
      restore()
    }
  })

  it('replaces a pending refresh with a fresh one when a reconnect is requested', async () => {
    const restore = quietWarnings()
    const source = new FakeGenerationSource()
    const signals: AbortSignal[] = []
    let connected = 0
    const controller = new ConnectionController(source.source, {
      onConnected: () => { connected++ },
    }, FAST, (signal) => {
      signals.push(signal)
      if (signals.length > 1) return Promise.resolve()
      return new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    })
    controller.start()
    try {
      await vi.waitFor(() => { expect(connected).toBe(1) })
      source.fail(new Error('socket dropped'))
      await vi.waitFor(() => { expect(signals).toHaveLength(1) })
      controller.reconnect()
      await vi.waitFor(() => { expect(connected).toBe(2) })
      expect(signals).toHaveLength(2)
      expect(signals[0]?.aborted).toBe(true)
      expect(signals[1]?.aborted).toBe(false)
    } finally {
      controller.stop()
      restore()
    }
  })
})
