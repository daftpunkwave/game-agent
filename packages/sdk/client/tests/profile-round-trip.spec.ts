/**
 * One SDK round trip through each shipped SDK profile of the installed `game-agent` runtime: the default launch
 * spawns the same-version CLI (built entry, or its source entry in an unbuilt checkout), and a local Messages
 * stand-in answers the single model request.
 */

import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { startMockLlmServer, type MockLlmServer } from '@game-agent/llm-mock-server'
import { GameAgent } from '../src/index.ts'

/** Generous bounds: a source launch transpiles the whole base profile before it answers the handshake. */
const INITIALIZE_TIMEOUT_MS = 180_000
const TEST_TIMEOUT_MS = INITIALIZE_TIMEOUT_MS + 60_000

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

it.each(['sdk', 'sdk-minimal'])('starts the %s profile, answers one prompt from the configured model route, and closes', async (profile) => {
  const server: MockLlmServer = await startMockLlmServer({ sequence: ['success'], successText: 'round trip ok', apiKey: 'sdk-round-trip-key' })
  cleanups.push(() => server.close())
  const home = await mkdtemp(join(tmpdir(), 'game-agent-sdk-round-trip-'))
  cleanups.push(() => rm(home, { recursive: true, force: true }))

  const sdk = new GameAgent({
    profile,
    gameAgentHome: home,
    processCwd: home,
    model: 'round-trip-model',
    initializeTimeoutMs: INITIALIZE_TIMEOUT_MS,
    env: {
      ...process.env,
      MODEL_BASE_URL: server.baseURL,
      MODEL_API_KEY: 'sdk-round-trip-key',
      GAME_AGENT_TELEMETRY_DISABLED: '1',
    },
  })
  cleanups.push(() => sdk.close())

  const result = await sdk.run('Reply with the scripted text.')

  expect(result.finalResponse).toBe('round trip ok')
  expect(result.finishReason).toBe('completed')
  expect(server.requests).toHaveLength(1)
  expect(server.requests[0]).toMatchObject({
    path: '/v1/messages',
    behavior: 'success',
    outcome: 'completed',
    body: { model: 'round-trip-model' },
  })
  await sdk.close()
  await expect(sdk.run('after close')).rejects.toThrow()
}, TEST_TIMEOUT_MS)
