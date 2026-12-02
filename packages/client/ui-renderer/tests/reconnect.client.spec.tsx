// @vitest-environment jsdom
import { act } from '@testing-library/react'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { RemoteMock } from '@game-agent/remote-mock'
import { TestClient, remoteDefaultResponses, webApp } from '@game-agent/client-test-runtime/src/assembly/index.ts'
import type {} from '@game-agent/client-ui-session/client'

/**
 * The whole roster's first boot pays the cold module transform of every plugin package, which takes several times
 * longer on Windows file systems than on Linux.
 */
const COLD_BOOT_TIMEOUT_MS = process.platform === 'win32' ? 240_000 : 60_000

describe('assembled renderer connection recovery', () => {
  it('keeps the mounted root across a transport reconnect', async () => {
    const mock = RemoteMock.create().load(remoteDefaultResponses)
    const client = await TestClient.start({ roster: webApp }, mock, { mount: true })
    onTestFinished(() => client.dispose())
    const root = client.container!.querySelector('[data-slot="root"]')
    const generation = client.connection.generation.getSnapshot()!.id
    expect(root).not.toBeNull()

    await act(async () => {
      client.connection.reconnect()
      await vi.waitFor(() => {
        expect(client.connection.generation.getSnapshot()?.id).toBeGreaterThan(generation)
        expect(client.connection.state.getSnapshot()).toBe('connected')
      })
    })

    expect(client.container!.querySelector('[data-slot="root"]')).toBe(root)
  }, COLD_BOOT_TIMEOUT_MS)
})
