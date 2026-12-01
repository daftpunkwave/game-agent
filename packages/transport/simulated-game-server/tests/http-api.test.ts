/**
 * Responsibilities: Verify the HTTP surface of the simulated game server: credentials, the account directory and account data API, clock control, loopback host checks, body limits, startup validation, and the wake-up timer.
 * Contracts: Each test starts a server on a free loopback port with a ManualClock and closes it afterwards.
 * Constraints: Only loopback requests; no external network.
 */
import { request as httpRequest } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { ManualClock, SeededRng } from '@game-agent/ports'
import { DEFAULT_GAME_RULES } from '@game-agent/simulated-game'
import { credentialMatches, presentedCredential, redactUrl, startSimulatedGameServer, type ServerTimers, type SimulatedGameServer } from '../src/index.ts'

const SERVICE = 'service-credential-for-tests'
const CONTROL = 'control-credential-for-tests'
const servers: SimulatedGameServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
})

class RecordingTimers implements ServerTimers {
  readonly armed: number[] = []
  set(_callback: () => void, milliseconds: number): unknown {
    this.armed.push(milliseconds)
    return milliseconds
  }
  clear(): void {}
}

async function start(options: { timers?: ServerTimers; maxBodyBytes?: number } = {}): Promise<{ server: SimulatedGameServer; clock: ManualClock }> {
  const clock = new ManualClock(Date.UTC(2026, 0, 1))
  const server = await startSimulatedGameServer({
    serviceCredential: SERVICE,
    controlCredential: CONTROL,
    baseClock: clock,
    rng: new SeededRng(1),
    timers: options.timers ?? new RecordingTimers(),
    rules: { ...DEFAULT_GAME_RULES, raid: { ...DEFAULT_GAME_RULES.raid, meanIntervalMs: 0 }, ambientChatIntervalMs: 0 },
    ...(options.maxBodyBytes === undefined ? {} : { maxBodyBytes: options.maxBodyBytes }),
  })
  servers.push(server)
  return { server, clock }
}

function call(server: SimulatedGameServer, path: string, init: { method?: string; credential?: string; body?: unknown } = {}): Promise<Response> {
  return fetch(`${server.url}${path}`, {
    method: init.method ?? 'GET',
    headers: { ...(init.credential === undefined ? {} : { authorization: `Bearer ${init.credential}` }), 'content-type': 'application/json' },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
}

describe('service API', () => {
  it('lists the account directory only with the service credential', async () => {
    const { server } = await start()
    expect((await call(server, '/service/accounts')).status).toBe(401)
    expect((await call(server, '/service/accounts', { credential: CONTROL })).status).toBe(401)
    const response = await call(server, `/service/accounts?key=${SERVICE}`)
    expect(response.status).toBe(200)
    expect(((await response.json()) as { accounts: unknown[] }).accounts).toEqual([
      { accountId: 'account-1', displayName: 'Northwatch', alliance: 'river-pact' },
      { accountId: 'account-2', displayName: 'Ashford', alliance: 'river-pact' },
      { accountId: 'account-3', displayName: 'Greycliff', alliance: 'stone-circle' },
    ])
  })

  it('stores account data with revisions and maps store errors to status codes', async () => {
    const { server } = await start()
    const path = '/service/accounts/account-1/data/memory/plan'
    expect((await call(server, path, { credential: SERVICE })).status).toBe(404)
    const created = await call(server, path, { method: 'PUT', credential: SERVICE, body: { value: { goal: 'walls' }, expectedRevision: 0 } })
    expect(created.status).toBe(200)
    expect(await created.json()).toMatchObject({ accountId: 'account-1', namespace: 'memory', key: 'plan', value: { goal: 'walls' }, revision: 1 })
    expect((await call(server, path, { method: 'PUT', credential: SERVICE, body: { value: 1, expectedRevision: 0 } })).status).toBe(409)
    expect((await call(server, path, { method: 'PUT', credential: SERVICE, body: { nothing: true } })).status).toBe(400)
    expect((await call(server, '/service/accounts/account-1/data/memory/Bad%20Key', { method: 'PUT', credential: SERVICE, body: { value: 1 } })).status).toBe(400)
    const listing = await call(server, '/service/accounts/account-1/data?namespace=memory', { credential: SERVICE })
    expect(((await listing.json()) as { entries: { key: string }[] }).entries.map((entry) => entry.key)).toEqual(['plan'])
    expect((await call(server, `${path}?expectedRevision=7`, { method: 'DELETE', credential: SERVICE })).status).toBe(409)
    expect((await call(server, `${path}?expectedRevision=1`, { method: 'DELETE', credential: SERVICE })).status).toBe(200)
    expect((await call(server, '/service/accounts/account-9/data', { credential: SERVICE })).status).toBe(404)
    expect((await call(server, '/service/accounts/account-9/data')).status).toBe(401)
    expect((await call(server, path, { method: 'POST', credential: SERVICE, body: {} })).status).toBe(405)
  })
})

describe('clock control', () => {
  it('changes rate, pauses, and steps the game clock with the control credential only', async () => {
    const timers = new RecordingTimers()
    const { server } = await start({ timers })
    expect((await call(server, '/control/clock', { method: 'POST', credential: SERVICE, body: { paused: true } })).status).toBe(401)
    server.world.execute('account-1', 'upgrade', { building: 'farm' })
    server.tick()
    expect(timers.armed.at(-1)).toBe(10 * 60_000)

    const fast = await call(server, '/control/clock', { method: 'POST', credential: CONTROL, body: { rate: 60 } })
    expect(await fast.json()).toMatchObject({ rate: 60, paused: false })
    expect(timers.armed.at(-1)).toBe(10_000)

    const paused = await call(server, '/control/clock', { method: 'POST', credential: CONTROL, body: { paused: true, stepMs: 10 * 60_000 } })
    expect(await paused.json()).toMatchObject({ paused: true })
    expect(server.world.snapshot('account-1').views['city']?.['farm']).toBe(2)
    expect((await call(server, '/control/clock', { method: 'POST', credential: CONTROL, body: { rate: -1 } })).status).toBe(400)
    expect((await call(server, '/control/clock', { method: 'POST', credential: CONTROL, body: { rate: 'fast' } })).status).toBe(400)
  })
})

describe('listener safety', () => {
  it('refuses non-loopback host names and oversized bodies', async () => {
    const { server } = await start({ maxBodyBytes: 64 })
    const status = await new Promise<number>((resolve, reject) => {
      const outgoing = httpRequest({ host: '127.0.0.1', port: server.port, path: '/service/accounts', headers: { host: 'attacker.example', authorization: `Bearer ${SERVICE}` } }, (response) => {
        response.resume()
        resolve(response.statusCode ?? 0)
      })
      outgoing.on('error', reject)
      outgoing.end()
    })
    expect(status).toBe(421)
    const large = await call(server, '/service/accounts/account-1/data/memory/plan', { method: 'PUT', credential: SERVICE, body: { value: 'x'.repeat(200) } })
    expect(large.status).toBe(413)
    expect((await call(server, '/nowhere', { credential: SERVICE })).status).toBe(404)
  })

  it('refuses short credentials at startup and keeps credentials out of logged URLs', async () => {
    await expect(startSimulatedGameServer({ serviceCredential: 'short', baseClock: new ManualClock(0), rng: new SeededRng(1) })).rejects.toThrow(/at least 16 characters/)
    expect(redactUrl(`http://127.0.0.1:1/accounts/account-1/mcp?key=${SERVICE}`)).toBe('/accounts/account-1/mcp?key=redacted')
    expect(credentialMatches(SERVICE, SERVICE)).toBe(true)
    expect(credentialMatches(`${SERVICE}x`, SERVICE)).toBe(false)
    expect(credentialMatches(undefined, SERVICE)).toBe(false)
    expect(credentialMatches('', '')).toBe(false)
  })
})

describe('presentedCredential', () => {
  const withHeader = (value: string) => new Request('http://127.0.0.1/', { headers: { authorization: value } })

  it('reads bearer tokens case-insensitively and prefers the header over the query', () => {
    expect(presentedCredential(withHeader(`Bearer ${SERVICE}`))).toBe(SERVICE)
    expect(presentedCredential(withHeader(`bearer   ${SERVICE}  `))).toBe(SERVICE)
    expect(presentedCredential(new Request(`http://127.0.0.1/?key=${CONTROL}`, { headers: { authorization: `Bearer ${SERVICE}` } }))).toBe(SERVICE)
    expect(presentedCredential(new Request(`http://127.0.0.1/?key=${CONTROL}`))).toBe(CONTROL)
  })

  it('ignores other schemes, empty tokens, and long malformed headers', () => {
    expect(presentedCredential(withHeader(`Basic ${SERVICE}`))).toBeUndefined()
    expect(presentedCredential(withHeader('Bearer    '))).toBeUndefined()
    expect(presentedCredential(withHeader(`Bearer${' '.repeat(50_000)}x`))).toBe('x')
    expect(presentedCredential(new Request('http://127.0.0.1/?key='))).toBeUndefined()
  })
})
