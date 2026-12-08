/**
 * Responsibilities: Verify run configuration parsing and environment-backed MCP header resolution.
 * Contracts: Missing secrets identify only the environment variable; resolved values are passed as HTTP headers.
 * Constraints: Uses an injected environment map and makes no network calls.
 */
import { describe, expect, it } from 'vitest'
import { parseRunConfig, resolveGameHeaders } from '../src/commands/run.ts'

const baseConfig = {
  agentId: 'account-1',
  tree: 'tree.json',
  visibility: 'visibility.json',
  game: {
    url: 'http://127.0.0.1:18090/accounts/account-1/mcp',
    snapshotTool: 'get_state',
  },
}

describe('game-agent run config', () => {
  it('parses the MCP transport options', () => {
    const config = parseRunConfig({
      ...baseConfig,
      game: {
        ...baseConfig.game,
        headers: { authorization: { env: 'GAME_AGENT_SIM_SERVICE_KEY', prefix: 'Bearer ' } },
        resourceConsumingTools: ['upgrade', 'train'],
        honorsIdempotencyKey: true,
        maxPagesPerPoll: 4,
      },
    })
    expect(config.game).toMatchObject({
      headers: { authorization: { env: 'GAME_AGENT_SIM_SERVICE_KEY', prefix: 'Bearer ' } },
      resourceConsumingTools: ['upgrade', 'train'],
      honorsIdempotencyKey: true,
      maxPagesPerPoll: 4,
    })
  })

  it('resolves header values from environment variables', () => {
    const value = 'secret-service-credential'
    const headers = resolveGameHeaders({ authorization: { env: 'SERVICE_KEY', prefix: 'Bearer ' } }, { SERVICE_KEY: value })
    expect(headers).toEqual({ authorization: 'Bearer secret-service-credential' })
  })

  it('reports a missing header variable by name and never includes its value', () => {
    expect(() => resolveGameHeaders({ authorization: { env: 'MISSING_SERVICE_KEY' } }, {})).toThrow('environment variable MISSING_SERVICE_KEY is not set')
  })

  it('does not accept inherited properties as environment variables', () => {
    const environment = Object.create({ SERVICE_KEY: 'inherited-secret' }) as Record<string, string | undefined>
    expect(() => resolveGameHeaders({ authorization: { env: 'SERVICE_KEY' } }, environment)).toThrow('environment variable SERVICE_KEY is not set')
  })

  it('rejects malformed transport configuration and invalid header values', () => {
    expect(() => parseRunConfig({ ...baseConfig, game: { ...baseConfig.game, resourceConsumingTools: [''] } })).toThrow('resourceConsumingTools')
    expect(() => parseRunConfig({ ...baseConfig, game: { ...baseConfig.game, maxPagesPerPoll: 0 } })).toThrow('maxPagesPerPoll')
    expect(() => resolveGameHeaders({ authorization: { env: 'SERVICE_KEY' } }, { SERVICE_KEY: 'bad\r\nInjected: yes' })).toThrow('invalid HTTP header')
  })
})
